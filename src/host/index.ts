import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-workspace'

export const inject = ['workspaceRegistry']

export function apply(ctx: Context): void {
  ctx.on('agent/created', async ({ agent, source, signal }) => {
    const { header } = agent.session
    if (source !== 'startup' || signal?.aborted || header.origin === 'subagent'
      || header.parentSession !== undefined || header.isSeeded) return undefined

    try {
      await ctx.workspaceRegistry.pinSession(agent.id)
    } catch (error) {
      // An optional sidebar operation must not veto Agent creation.
      ctx.logger.warn('dsh-auto-pin-session: could not pin %s: %s', agent.id, error)
    }
    return undefined
  })
}
