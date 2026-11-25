import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, inject } from '../index.js'

function setup(pin: (id: string) => Promise<void>) {
  const warnings: unknown[][] = []
  let listener: ((payload: unknown) => Promise<undefined>) | undefined
  const ctx = {
    on(event: string, callback: typeof listener) {
      assert.equal(event, 'agent/created')
      listener = callback
      return () => { listener = undefined }
    },
    workspaceRegistry: { pinSession: pin },
    logger: { warn: (...args: unknown[]) => warnings.push(args) },
  }
  apply(ctx)
  assert.ok(listener)
  return { start: listener, warnings }
}

function created(source = 'startup', header = {}, signal?: AbortSignal) {
  return { source, agent: { id: 'new-session', session: { header: { isSeeded: false, ...header } } }, signal }
}

test('uses the native registry to pin a new top-level session and awaits durability', async () => {
  assert.deepEqual(inject, ['workspaceRegistry'])
  const calls: string[] = []
  const pin = Promise.withResolvers<void>()
  const { start, warnings } = setup(id => {
    calls.push(id)
    return pin.promise
  })
  let finished = false
  const result = start(created()).then(() => { finished = true })
  assert.deepEqual(calls, ['new-session'])
  await Promise.resolve()
  assert.equal(finished, false)
  pin.resolve()
  await result
  assert.equal(finished, true)
  assert.deepEqual(warnings, [])
})

test('ignores reopened, reset, compacted, forked, seeded, child and cancelled sessions', async () => {
  const { start, warnings } = setup(() => {
    assert.fail('must not attempt to pin')
  })
  for (const payload of [
    created('resume'),
    created('clear'),
    created('compact'),
    created('startup', { parentSession: 'parent' }),
    created('startup', { isSeeded: true }),
    created('startup', { origin: 'subagent' }),
    created('startup', {}, AbortSignal.abort()),
  ]) {
    assert.equal(await start(payload), undefined)
  }
  assert.deepEqual(warnings, [])
})

test('a pin failure is reported without blocking session start', async () => {
  const failure = new Error('workspace write rejected')
  const { start, warnings } = setup(async () => { throw failure })
  assert.equal(await start(created()), undefined)
  assert.deepEqual(warnings, [['dsh-auto-pin-session: could not pin %s: %s', 'new-session', failure]])
})
