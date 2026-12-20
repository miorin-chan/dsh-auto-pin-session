import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, inject } from '../index.js'

interface FakeMessage {
  id: string
  role: 'user'
  source?: { kind: string }
}

interface TurnBoundary {
  openTurnStartSeq: number | null
  lastTurn: number
}

interface FakeSessionEvent {
  type: string
  data?: Record<string, unknown>
}

interface FakeSession {
  id: string
  header: {
    isSeeded: boolean
    origin?: string
    parentSession?: string
    [key: string]: unknown
  }
  turnBoundary: TurnBoundary
}

interface FakeAgent {
  id: string
  session: FakeSession
  inbox: {
    nextTurn: FakeMessage[]
    nextStep: FakeMessage[]
  }
}

interface AgentInitOptions {
  header?: Record<string, unknown>
  turnBoundary?: TurnBoundary
  nextTurn?: FakeMessage[]
  nextStep?: FakeMessage[]
}

interface CreatedOptions extends AgentInitOptions {
  signal?: AbortSignal
  id?: string
}

function makeMessage(id: string, kind: string | undefined = 'user'): FakeMessage {
  return {
    id,
    role: 'user',
    ...(kind === undefined ? {} : { source: { kind } }),
  }
}

function makeSession(
  id = 'native-session',
  options: Pick<AgentInitOptions, 'header' | 'turnBoundary'> = {},
): FakeSession {
  const { header = {}, turnBoundary = { openTurnStartSeq: null, lastTurn: 0 } } = options
  return {
    id,
    header: { isSeeded: false, ...header },
    turnBoundary: { ...turnBoundary },
  }
}

function makeAgent(id = 'new-session', options: AgentInitOptions = {}): FakeAgent {
  const { header = {}, turnBoundary = { openTurnStartSeq: null, lastTurn: 0 }, nextTurn = [], nextStep = [] } = options
  return {
    id,
    session: makeSession(id, { header, turnBoundary }),
    inbox: {
      nextTurn: [...nextTurn],
      nextStep: [...nextStep],
    },
  }
}

function created(source = 'startup', options: CreatedOptions = {}) {
  const { signal, id = 'new-session', ...agentOptions } = options
  return {
    source,
    agent: makeAgent(id, agentOptions),
    signal,
  }
}

function setup(
  pin: (id: string) => Promise<void>,
  existingAgents: readonly FakeAgent[] = [],
  existingSessions: readonly FakeSession[] = existingAgents.map(agent => agent.session),
) {
  const warnings: unknown[][] = []
  const listeners = new Map<string, { callback: (...args: unknown[]) => unknown; options?: { global?: boolean } }>()
  const agentById = new Map<string, FakeAgent>(existingAgents.map(agent => [agent.id, agent]))
  let msgSeq = 0
  const ctx = {
    on(event: string, callback: (...args: unknown[]) => unknown, options?: { global?: boolean }) {
      assert.ok(!listeners.has(event))
      listeners.set(event, { callback, options })
      return () => { listeners.delete(event) }
    },
    agents: {
      list: () => [...existingAgents],
      get: (id: string) => agentById.get(id),
      turnBoundaryOf: (session: FakeSession) => session.turnBoundary,
    },
    sessions: {
      list: () => [...existingSessions],
    },
    workspaceRegistry: { pinSession: pin },
    logger: { warn: (...args: unknown[]) => warnings.push(args) },
  }
  apply(ctx)
  assert.deepEqual([...listeners.keys()].sort(), [
    'agent/created',
    'agent/disposed',
    'agent/inbox/inserted',
    'session/created',
    'session/disposed',
    'session/event',
  ])
  for (const event of ['session/created', 'session/disposed', 'session/event']) {
    assert.deepEqual(listeners.get(event)?.options, { global: true })
  }
  return {
    start: (payload: ReturnType<typeof created>) => {
      agentById.set(payload.agent.id, payload.agent)
      return listeners.get('agent/created')!.callback(payload)
    },
    dispose: (agent: FakeAgent) => {
      agentById.delete(agent.id)
      return listeners.get('agent/disposed')!.callback({ agent })
    },
    insert: (
      agent: FakeAgent,
      kind: string | undefined = 'user',
      target: 'next-turn' | 'next-step' = 'next-turn',
    ) => {
      const message = makeMessage(`msg-${++msgSeq}`, kind)
      if (target === 'next-turn') agent.inbox.nextTurn.push(message)
      else agent.inbox.nextStep.push(message)
      return listeners.get('agent/inbox/inserted')!.callback({ agent, message })
    },
    startTurn: (agent: FakeAgent, { open = false, lastTurn = 1 } = {}) => {
      agent.session.turnBoundary = { openTurnStartSeq: open ? 0 : null, lastTurn }
    },
    createSession: (session: FakeSession) => listeners.get('session/created')!.callback(session),
    disposeSession: (session: FakeSession) => listeners.get('session/disposed')!.callback(session),
    emitSessionEvent: (session: FakeSession, event: FakeSessionEvent) =>
      listeners.get('session/event')!.callback(session, event),
    warnings,
  }
}

test('pins only when each new top-level session receives its first user send', async () => {
  assert.deepEqual(inject, ['agents', 'sessions', 'workspaceRegistry'])
  const calls: string[] = []
  const pin = Promise.withResolvers<void>()
  const { start, insert, warnings } = setup(id => {
    calls.push(id)
    return pin.promise
  })
  const first = created()
  const second = created('startup', { id: 'second-session' })
  assert.equal(start(first), undefined)
  assert.equal(start(second), undefined)

  // Passive next-step context neither pins nor drops eligibility.
  insert(first.agent, 'runtime-context', 'next-step')
  insert(second.agent, 'runtime-context', 'next-step')
  assert.deepEqual(calls, [])

  assert.equal(insert(second.agent), undefined)
  insert(second.agent)
  assert.deepEqual(calls, ['second-session'])
  insert(first.agent)
  assert.deepEqual(calls, ['second-session', 'new-session'])
  pin.resolve()
  await pin.promise

  // Further sends after the registry write (or a manual unpin) cannot re-pin either session.
  insert(first.agent)
  insert(second.agent)
  assert.deepEqual(calls, ['second-session', 'new-session'])
  assert.deepEqual(warnings, [])
})

test('pins resumed blank sessions but ignores resumed non-blank or pre-queued sessions', () => {
  const calls: string[] = []
  const { start, insert, warnings } = setup(async id => { calls.push(id) })

  const blankResumed = created('resume', { id: 'blank-resumed' })
  const blankWithPassiveContext = created('resume', {
    id: 'blank-with-context',
    nextStep: [makeMessage('pre-ctx', 'runtime-context')],
  })
  const rejected = [
    created('resume', { id: 'had-turn', turnBoundary: { openTurnStartSeq: null, lastTurn: 1 } }),
    created('resume', { id: 'open-turn', turnBoundary: { openTurnStartSeq: 0, lastTurn: 0 } }),
    created('resume', { id: 'queued-turn', nextTurn: [makeMessage('pre-turn', 'schedule')] }),
    created('resume', { id: 'queued-user-step', nextStep: [makeMessage('pre-user', 'user')] }),
    created('resume', { id: 'queued-goal-step', nextStep: [makeMessage('pre-goal', 'goal')] }),
  ]

  for (const payload of [blankResumed, blankWithPassiveContext, ...rejected]) {
    start(payload)
  }

  for (const payload of rejected) {
    insert(payload.agent)
  }
  assert.deepEqual(calls, [])

  insert(blankResumed.agent)
  insert(blankResumed.agent)
  insert(blankWithPassiveContext.agent)
  insert(blankWithPassiveContext.agent)
  assert.deepEqual(calls, ['blank-resumed', 'blank-with-context'])
  assert.deepEqual(warnings, [])
})

test('pins already-live blank agents present on apply while ignoring ineligible live agents', () => {
  const calls: string[] = []
  const liveBlank = makeAgent('live-blank')
  const liveRejected = [
    makeAgent('live-turned', { turnBoundary: { openTurnStartSeq: null, lastTurn: 1 } }),
    makeAgent('live-open-turn', { turnBoundary: { openTurnStartSeq: 0, lastTurn: 0 } }),
    makeAgent('live-forked', { header: { parentSession: 'parent' } }),
    makeAgent('live-seeded', { header: { isSeeded: true } }),
    makeAgent('live-subagent', { header: { origin: 'subagent' } }),
    makeAgent('live-queued-turn', { nextTurn: [makeMessage('pre-turn', 'user')] }),
    makeAgent('live-queued-user-step', { nextStep: [makeMessage('pre-step', 'user')] }),
    makeAgent('live-queued-goal-step', { nextStep: [makeMessage('pre-goal', 'goal')] }),
  ]

  const { insert, warnings } = setup(async id => { calls.push(id) }, [liveBlank, ...liveRejected])

  for (const agent of liveRejected) {
    insert(agent)
  }
  assert.deepEqual(calls, [])

  insert(liveBlank)
  insert(liveBlank)
  assert.deepEqual(calls, ['live-blank'])
  assert.deepEqual(warnings, [])
})

test('pins blank sessions started with /goal once, with or without attachments', () => {
  const calls: string[] = []
  const { start, insert, warnings } = setup(async id => { calls.push(id) })

  const goalOnly = created('startup', { id: 'goal-only' })
  const goalWithAttachments = created('startup', { id: 'goal-with-attachments' })
  start(goalOnly)
  start(goalWithAttachments)

  // Without attachments: first round enters inbox with source.kind === 'goal'.
  insert(goalOnly.agent, 'goal', 'next-turn')
  insert(goalOnly.agent, 'goal', 'next-turn')
  insert(goalOnly.agent, 'user', 'next-turn')

  // With attachments: submitObjectiveAttachments sends 'user', then driver queues 'goal'.
  insert(goalWithAttachments.agent, 'user', 'next-turn')
  insert(goalWithAttachments.agent, 'goal', 'next-turn')

  assert.deepEqual(calls, ['goal-only', 'goal-with-attachments'])
  assert.deepEqual(warnings, [])
})

test('drops eligibility when a scheduled message or non-user turn claims a blank session', () => {
  const calls: string[] = []
  const { start, insert, startTurn, warnings } = setup(async id => { calls.push(id) })

  const scheduledBeforeTurn = created('startup', { id: 'scheduled-before-turn' })
  const scheduledAfterTurn = created('startup', { id: 'scheduled-after-turn' })
  const nonUserSteerTurn = created('startup', { id: 'non-user-steer-turn' })
  const passiveStepWhileBlank = created('startup', { id: 'passive-step-while-blank' })

  for (const payload of [scheduledBeforeTurn, scheduledAfterTurn, nonUserSteerTurn, passiveStepWhileBlank]) {
    start(payload)
  }

  insert(scheduledBeforeTurn.agent, 'schedule', 'next-turn')
  insert(scheduledBeforeTurn.agent, 'user', 'next-turn')

  insert(scheduledAfterTurn.agent, 'schedule', 'next-turn')
  startTurn(scheduledAfterTurn.agent, { lastTurn: 1 })
  insert(scheduledAfterTurn.agent, 'user', 'next-turn')

  insert(nonUserSteerTurn.agent, 'runtime-context', 'next-step')
  startTurn(nonUserSteerTurn.agent, { open: true, lastTurn: 0 })
  insert(nonUserSteerTurn.agent, 'user', 'next-turn')

  // Contrast: passive next-step while still blank leaves eligibility intact.
  insert(passiveStepWhileBlank.agent, 'runtime-context', 'next-step')
  insert(passiveStepWhileBlank.agent, 'user', 'next-turn')

  assert.deepEqual(calls, ['passive-step-while-blank'])
  assert.deepEqual(warnings, [])
})

test('ignores sends from cleared, compacted, forked, seeded, child, cancelled and disposed agents', () => {
  const calls: string[] = []
  const { start, dispose, insert, warnings } = setup(async id => { calls.push(id) })
  for (const payload of [
    created('clear', { id: 'cleared-zero', turnBoundary: { openTurnStartSeq: null, lastTurn: 0 } }),
    created('clear', { id: 'cleared-one', turnBoundary: { openTurnStartSeq: null, lastTurn: 1 } }),
    created('compact', { id: 'compacted', turnBoundary: { openTurnStartSeq: null, lastTurn: 0 } }),
    created('startup', { header: { parentSession: 'parent' } }),
    created('startup', { header: { isSeeded: true } }),
    created('startup', { header: { origin: 'subagent' } }),
    created('startup', { signal: AbortSignal.abort() }),
  ]) {
    start(payload)
    insert(payload.agent)
  }
  const closed = created()
  start(closed)
  dispose(closed.agent)
  insert(closed.agent)
  assert.deepEqual(calls, [])
  assert.deepEqual(warnings, [])
})

test('logs a pin failure without interrupting or retrying a send', async () => {
  const failure = new Error('workspace write rejected')
  let attempts = 0
  const { start, insert, warnings } = setup(async () => { attempts++; throw failure })
  const fresh = created()
  start(fresh)
  assert.equal(insert(fresh.agent), undefined)
  await Promise.resolve()
  insert(fresh.agent)
  assert.equal(attempts, 1)
  assert.deepEqual(warnings, [['dsh-auto-pin-session: could not pin %s: %s', 'new-session', failure]])
})

test('pins agent-less native sessions once on their first human Turn-1 message', () => {
  const calls: string[] = []
  const preExistingBlank = makeSession('live-acp-blank')
  const { createSession, emitSessionEvent, warnings } = setup(
    async id => { calls.push(id) },
    [],
    [preExistingBlank],
  )

  const acpSession = makeSession('acp-new')
  createSession(acpSession)
  emitSessionEvent(acpSession, { type: 'turn/start', data: { turn: 1 } })
  emitSessionEvent(acpSession, { type: 'system/message', data: {} })
  assert.deepEqual(calls, [])

  emitSessionEvent(acpSession, { type: 'user/message', data: { source: { kind: 'user', acpProfile: 'codex' } } })
  emitSessionEvent(acpSession, { type: 'user/message', data: { source: { kind: 'user', acpProfile: 'codex' } } })
  assert.deepEqual(calls, ['acp-new'])

  // Already-live unowned blank session present on apply also pins once on Turn-1 user message.
  emitSessionEvent(preExistingBlank, { type: 'turn/start', data: { turn: 1 } })
  emitSessionEvent(preExistingBlank, { type: 'user/message', data: { source: { kind: 'user' } } })
  emitSessionEvent(preExistingBlank, { type: 'user/message', data: { source: { kind: 'user' } } })
  assert.deepEqual(calls, ['acp-new', 'live-acp-blank'])
  assert.deepEqual(warnings, [])
})

test('excludes side, subagent, forked, seeded, non-blank, autonomous-wake, disposed, and agent-claimed sessions', () => {
  const calls: string[] = []
  const { start, createSession, disposeSession, emitSessionEvent, warnings } = setup(async id => { calls.push(id) })

  for (const session of [
    makeSession('side-session', { header: { origin: 'side' } }),
    makeSession('subagent-session', { header: { origin: 'subagent' } }),
    makeSession('forked-session', { header: { parentSession: 'parent' } }),
    makeSession('seeded-session', { header: { isSeeded: true } }),
    makeSession('non-blank-session', { turnBoundary: { openTurnStartSeq: null, lastTurn: 1 } }),
  ]) {
    createSession(session)
    emitSessionEvent(session, { type: 'user/message', data: { source: { kind: 'user' } } })
  }

  // Autonomous wake on turn 1 revokes eligibility before a later human message.
  const acpWake = makeSession('acp-wake')
  createSession(acpWake)
  emitSessionEvent(acpWake, { type: 'turn/start', data: { turn: 1 } })
  emitSessionEvent(acpWake, { type: 'user/message', data: { source: { kind: 'user', acpWake: { source: 'watcher', summary: 'wake' } } } })
  emitSessionEvent(acpWake, { type: 'user/message', data: { source: { kind: 'user' } } })

  const scheduled = makeSession('scheduled-native')
  createSession(scheduled)
  emitSessionEvent(scheduled, { type: 'user/message', data: { source: { kind: 'schedule' } } })
  emitSessionEvent(scheduled, { type: 'user/message', data: { source: { kind: 'user' } } })

  // Assistant output, turn/end, or turn > 1 before a user message revokes eligibility.
  const assistantFirst = makeSession('assistant-first')
  createSession(assistantFirst)
  emitSessionEvent(assistantFirst, { type: 'assistant/message', data: {} })
  emitSessionEvent(assistantFirst, { type: 'user/message', data: { source: { kind: 'user' } } })

  const endedFirst = makeSession('ended-first')
  createSession(endedFirst)
  emitSessionEvent(endedFirst, { type: 'turn/end', data: { turn: 1 } })
  emitSessionEvent(endedFirst, { type: 'user/message', data: { source: { kind: 'user' } } })

  const laterTurn = makeSession('later-turn')
  createSession(laterTurn)
  emitSessionEvent(laterTurn, { type: 'turn/start', data: { turn: 2 } })
  emitSessionEvent(laterTurn, { type: 'user/message', data: { source: { kind: 'user' } } })

  // Disposed before first send never pins.
  const disposed = makeSession('disposed-native')
  createSession(disposed)
  disposeSession(disposed)
  emitSessionEvent(disposed, { type: 'user/message', data: { source: { kind: 'user' } } })

  // Once claimed by an Agent (even with source: 'clear'), Agent rules govern it.
  const claimed = created('clear', { id: 'claimed-by-clear' })
  createSession(claimed.agent.session)
  start(claimed)
  emitSessionEvent(claimed.agent.session, { type: 'user/message', data: { source: { kind: 'user' } } })

  assert.deepEqual(calls, [])
  assert.deepEqual(warnings, [])
})
