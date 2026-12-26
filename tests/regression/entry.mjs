// Load the actual npm archive. Only DSH's registration services are substituted.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const pkg = JSON.parse(readFileSync('package.json'))
const installed = name => import(pathToFileURL(resolve(pkg.exports[name])).href)
const slots = [], locales = [], shortcuts = [], modules = []
globalThis.location = new URL('http://127.0.0.1/')
globalThis.window = {
  __ModuleLoader__: {load: spec => modules.push(spec)},
  addEventListener() {}, removeEventListener() {},
}
globalThis.document = {
  querySelectorAll: () => [], createElement: () => ({dataset: {}, remove() {}}),
  head: {append() {}, appendChild() {}},
}
const ctx = {
  effect: f => f(), on() {}, inject: (_, f) => f(ctx),
  slots: {
    inject: (_, f) => f(),
    register(spec, render) {
      assert.equal(typeof render, 'function')
      slots.push(spec)
    },
  },
  locale: {register: (id, dict) => locales.push({id, dict}), bind: () => key => key},
  shortcuts: {register: s => shortcuts.push(s)},
  remote: {$mount: async () => () => {}},
}
await installed('./client')
assert.deepEqual(modules.map(m => m.id), [pkg.name])
const client = modules[0].factory(name => {
  assert.ok(['react', 'react-dom'].includes(name), name)
  return {}
})
await client.apply(ctx)
assert.deepEqual(locales.map(x => x.id), [pkg.name])
assert.deepEqual(Object.keys(locales[0].dict).sort(), 'de en es fr ja pt ru zh'.split(' '))
assert.deepEqual(slots.map(s => [s.name, s.locale]), [['conversation.input.activity', pkg.name]])
const host = await installed('.')
assert.deepEqual(shortcuts.map(s => s.id), ['dictation.toggle'])
assert.deepEqual(shortcuts[0].defaults, {
  'desktop:windows': {code: 'KeyM', modifiers: ['primary']},
  'web:windows': {code: 'KeyM', modifiers: ['primary', 'shift']},
})
assert.ok(host.default.inject.includes('typert') && host.default.inject.includes('llm'))
assert.equal(typeof host.default.prototype.listen, 'function')
