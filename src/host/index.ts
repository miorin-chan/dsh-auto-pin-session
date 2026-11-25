import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-workspace'

export const inject = ['workspaceRegistry']

export function apply(ctx: Context): void {
  const awaitingFirstSend = new WeakSet<Agent>()

  ctx.on('agent/created', ({ agent, source, signal }) => {
    const { header } = agent.session
    if (source === 'startup' && !signal?.aborted && header.origin !== 'subagent'
      && header.parentSession === undefined && !header.isSeeded) {
      awaitingFirstSend.add(agent)
    }
    return undefined
  })

  ctx.on('agent/disposed', ({ agent }) => {
    awaitingFirstSend.delete(agent)
  })

  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    if (message.source?.kind !== 'user' || !awaitingFirstSend.delete(agent)) return

    // Consume eligibility before the async write so later sends cannot undo a manual unpin.
    void ctx.workspaceRegistry.pinSession(agent.id).catch(error => {
      ctx.logger.warn('dsh-auto-pin-session: could not pin %s: %s', agent.id, error)
    })
  })
}
