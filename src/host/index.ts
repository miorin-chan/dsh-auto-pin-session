import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-workspace'

export const inject = ['agents', 'workspaceRegistry']

function isBlankSession(ctx: Context, agent: Agent): boolean {
  const boundary = ctx.agents.turnBoundaryOf(agent.session)
  return boundary.openTurnStartSeq === null && boundary.lastTurn === 0
}

function isUserInitiatedSource(kind: string | undefined): boolean {
  return kind === 'user' || kind === 'goal'
}

function isEligibleBlankAgent(ctx: Context, agent: Agent): boolean {
  const { header } = agent.session
  if (header.origin === 'subagent' || header.parentSession !== undefined || header.isSeeded) {
    return false
  }
  if (!isBlankSession(ctx, agent)) return false
  return agent.inbox.nextTurn.length === 0
    && !agent.inbox.nextStep.some(item => isUserInitiatedSource(item.source?.kind))
}

export function apply(ctx: Context): void {
  const awaitingFirstSend = new WeakSet<Agent>()
  const trackIfEligible = (agent: Agent): void => {
    if (isEligibleBlankAgent(ctx, agent)) awaitingFirstSend.add(agent)
  }

  for (const agent of ctx.agents.list()) trackIfEligible(agent)

  ctx.on('agent/created', ({ agent, source, signal }) => {
    if ((source === 'startup' || source === 'resume') && !signal?.aborted) {
      trackIfEligible(agent)
    }
    return undefined
  })

  ctx.on('agent/disposed', ({ agent }) => {
    awaitingFirstSend.delete(agent)
  })

  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    if (!awaitingFirstSend.has(agent)) return
    if (!isBlankSession(ctx, agent)) {
      awaitingFirstSend.delete(agent)
      return
    }
    if (!isUserInitiatedSource(message.source?.kind)) {
      // Drop eligibility if a non-user wakeup (such as a scheduled task) claims the next turn.
      if (agent.inbox.nextTurn.some(item => item.id === message.id)) {
        awaitingFirstSend.delete(agent)
      }
      return
    }

    // Consume eligibility before the async write so later sends cannot undo a manual unpin.
    awaitingFirstSend.delete(agent)
    void ctx.workspaceRegistry.pinSession(agent.id).catch(error => {
      ctx.logger.warn('dsh-auto-pin-session: could not pin %s: %s', agent.id, error)
    })
  })
}
