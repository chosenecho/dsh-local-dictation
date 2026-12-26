import test from 'node:test'
import assert from 'node:assert/strict'
import {polish} from '../host/cleanup.ts'

const route = {provider: 'lab', model: 'one'}
const other = {...route, provider: 'other'}
function fixture({active = true, finish = 'stop', changeAt} = {}) {
  let current = route
  const calls = []
  const ctx = {
    agents: {get: () => active ? {model: {current: () => current}} : undefined},
    sessionQuery: {async observeSession(sid, {signal}) {
      assert.equal(sid, 'session')
      signal.throwIfAborted()
      return {
        projections: {values: {modelSelection: {next: current}}},
        [Symbol.dispose]() { calls.push('dispose') },
      }
    }},
    llm: {async prepareCall(config, signal) {
      calls.push('prepare')
      assert.deepEqual(config, {...route, maxTokens: 2048})
      if (changeAt === 'prepare') current = other
      return {config, async *stream(options) {
        calls.push('stream')
        assert.equal(options.signal, signal)
        assert.equal(options.sessionId, 'session')
        assert.equal(options.purpose, 'dictation-cleanup')
        assert.equal(options.provider, route.provider)
        assert.equal(options.model, route.model)
        assert.equal(options.messages.length, 1)
        const [message] = options.messages
        assert.equal(message.role, 'user')
        assert.deepEqual(JSON.parse(message.content[0].text), {参考语境: 'ctx', 本次转写: 'raw'})
        yield {type: 'reasoning-delta', index: 0, text: 'ignored'}
        yield {type: 'text-delta', index: 1, text: 'clean'}
        if (changeAt === 'stream') current = other
        yield {type: 'finish', reason: {kind: finish}}
      }}
    }},
  }
  const run = () => polish(ctx, 'session', {...route, context: 'ctx'}, 'raw',
    new AbortController().signal, () => calls.push('start'))
  return {run, calls}
}

test('整理按会话投影复核授权，释放每次观察，只返回完整正文', async () => {
  const {run, calls} = fixture({active: false})
  assert.equal(await run(), 'clean')
  assert.deepEqual(calls, ['dispose', 'prepare', 'dispose', 'start', 'stream', 'dispose'])
})

test('准备后切换提供方不发送，流结束前切换不采纳，截断不定稿', async () => {
  const before = fixture({changeAt: 'prepare'})
  await assert.rejects(before.run(), /route/)
  assert.deepEqual(before.calls, ['prepare'])
  const during = fixture({changeAt: 'stream'})
  await assert.rejects(during.run(), /route/)
  assert.deepEqual(during.calls, ['prepare', 'start', 'stream'])
  await assert.rejects(fixture({finish: 'length'}).run(), /incomplete/)
})
