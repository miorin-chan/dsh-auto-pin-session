import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, inject } from '../index.js'

function setup(pin: (id: string) => Promise<void>) {
  const warnings: unknown[][] = []
  const listeners = new Map<string, (payload: unknown) => void>()
  const ctx = {
    on(event: string, callback: (payload: unknown) => void) {
      assert.ok(!listeners.has(event))
      listeners.set(event, callback)
      return () => { listeners.delete(event) }
    },
    workspaceRegistry: { pinSession: pin },
    logger: { warn: (...args: unknown[]) => warnings.push(args) },
  }
  apply(ctx)
  assert.deepEqual([...listeners.keys()].sort(), ['agent/created', 'agent/disposed', 'agent/inbox/inserted'])
  return {
    start: (payload: ReturnType<typeof created>) => listeners.get('agent/created')!(payload),
    dispose: (agent: ReturnType<typeof created>['agent']) => listeners.get('agent/disposed')!({ agent }),
    insert: (agent: ReturnType<typeof created>['agent'], kind = 'user') =>
      listeners.get('agent/inbox/inserted')!({ agent, message: { role: 'user', source: { kind } } }),
    warnings,
  }
}

function created(source = 'startup', header = {}, signal?: AbortSignal, id = 'new-session') {
  return { source, agent: { id, session: { header: { isSeeded: false, ...header } } }, signal }
}

test('pins only when each new top-level session receives its first user send', async () => {
  assert.deepEqual(inject, ['workspaceRegistry'])
  const calls: string[] = []
  const pin = Promise.withResolvers<void>()
  const { start, insert, warnings } = setup(id => {
    calls.push(id)
    return pin.promise
  })
  const first = created()
  const second = created('startup', {}, undefined, 'second-session')
  assert.equal(start(first), undefined)
  assert.equal(start(second), undefined)
  insert(first.agent, 'runtime-context')
  insert(second.agent, 'schedule')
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

test('ignores sends from reopened, reset, compacted, forked, seeded, child, cancelled and disposed agents', () => {
  const calls: string[] = []
  const { start, dispose, insert, warnings } = setup(async id => { calls.push(id) })
  for (const payload of [
    created('resume'),
    created('clear'),
    created('compact'),
    created('startup', { parentSession: 'parent' }),
    created('startup', { isSeeded: true }),
    created('startup', { origin: 'subagent' }),
    created('startup', {}, AbortSignal.abort()),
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
