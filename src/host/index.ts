import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-workspace'

export const inject = ['agents', 'sessions', 'workspaceRegistry'] satisfies (keyof Context)[]
type PluginContext = Pick<Context, (typeof inject)[number] | 'on' | 'logger'>

type Session = Agent['session']

function isBlankSession(ctx: PluginContext, session: Session): boolean {
  const boundary = ctx.agents.turnBoundaryOf(session)
  return boundary.openTurnStartSeq === null && boundary.lastTurn === 0
}

function isUserInitiatedSource(source: unknown): boolean {
  if (typeof source !== 'object' || source === null) return false
  const record = source as { readonly kind?: unknown; readonly acpWake?: unknown }
  return (record.kind === 'user' || record.kind === 'goal') && record.acpWake === undefined
}

function isEligibleSession(ctx: PluginContext, session: Session): boolean {
  const { header } = session
  if (
    header.origin === 'subagent'
    || header.origin === 'side'
    || header.parentSession !== undefined
    || header.isSeeded
  ) {
    return false
  }
  return isBlankSession(ctx, session)
}

function isEligibleBlankAgent(ctx: PluginContext, agent: Agent): boolean {
  if (!isEligibleSession(ctx, agent.session)) return false
  return agent.inbox.nextTurn.length === 0
    && !agent.inbox.nextStep.some(item => isUserInitiatedSource(item.source))
}

function pin(ctx: PluginContext, sessionId: Session['id']): void {
  void ctx.workspaceRegistry.pinSession(sessionId).catch(error => {
    ctx.logger.warn('dsh-auto-pin-session: could not pin %s: %s', sessionId, error)
  })
}

export function apply(ctx: PluginContext): void {
  const awaitingAgentSend = new WeakSet<Agent>()
  const awaitingSessionSend = new WeakSet<Session>()
  const ownedSessions = new WeakSet<Session>()

  for (const agent of ctx.agents.list()) {
    ownedSessions.add(agent.session)
    if (isEligibleBlankAgent(ctx, agent)) awaitingAgentSend.add(agent)
  }

  for (const session of ctx.sessions.list()) {
    if (!ownedSessions.has(session) && isEligibleSession(ctx, session)) {
      awaitingSessionSend.add(session)
    }
  }

  ctx.on('agent/created', ({ agent, source, signal }) => {
    awaitingSessionSend.delete(agent.session)
    if ((source === 'startup' || source === 'resume') && !signal?.aborted && isEligibleBlankAgent(ctx, agent)) {
      awaitingAgentSend.add(agent)
    }
    return undefined
  })

  ctx.on('agent/disposed', ({ agent }) => {
    awaitingAgentSend.delete(agent)
  })

  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    if (!awaitingAgentSend.has(agent)) return
    if (!isBlankSession(ctx, agent.session)) {
      awaitingAgentSend.delete(agent)
      return
    }
    if (!isUserInitiatedSource(message.source)) {
      // Drop eligibility if a non-user wakeup (such as a scheduled task) claims the next turn.
      if (agent.inbox.nextTurn.some(item => item.id === message.id)) {
        awaitingAgentSend.delete(agent)
      }
      return
    }

    // Consume eligibility before the async write so later sends cannot undo a manual unpin.
    awaitingAgentSend.delete(agent)
    pin(ctx, agent.id)
  })

  // SessionStore emits session/* scoped to the Session, so global: true observes all sessions.
  ctx.on('session/created', session => {
    if (ctx.agents.get(session.id)?.session !== session && isEligibleSession(ctx, session)) {
      awaitingSessionSend.add(session)
    }
  }, { global: true })

  ctx.on('session/disposed', session => {
    awaitingSessionSend.delete(session)
  }, { global: true })

  ctx.on('session/event', (session, event) => {
    if (!awaitingSessionSend.has(session)) return
    if (ctx.agents.get(session.id)?.session === session) {
      awaitingSessionSend.delete(session)
      return
    }
    if (event.type === 'turn/start') {
      if (event.data.turn !== 1) awaitingSessionSend.delete(session)
      return
    }
    if (event.type === 'assistant/message' || event.type === 'turn/end') {
      awaitingSessionSend.delete(session)
      return
    }
    if (event.type === 'user/message') {
      awaitingSessionSend.delete(session)
      if (isUserInitiatedSource(event.data.source)) pin(ctx, session.id)
    }
  }, { global: true })
}
