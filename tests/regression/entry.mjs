// Load the actual npm archive. Simulate DSH, React and browser services.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const pkg = JSON.parse(readFileSync('package.json'))
const installed = name => import(pathToFileURL(resolve(pkg.exports[name])).href)
const slots = [], locales = [], shortcuts = [], modules = []
globalThis.location = new URL('http://127.0.0.1/')
let mounted, renderActivity
globalThis.window = Object.assign(new EventTarget(), {
  __ModuleLoader__: {load: spec => modules.push(spec)},
  Highlight: class {},
})
globalThis.document = Object.assign(new EventTarget(), {
  querySelectorAll: () => [], createElement: () => ({dataset: {}, remove() {}}),
  head: {append() {}, appendChild() {}},
})
const ctx = {
  effect: f => f(), on() {}, inject: (keys, f) => {
    assert.equal(mounted.package, pkg.name)
    assert.deepEqual(keys, ['remote:dictation', 'slots', 'shortcuts', 'modelDirectories'])
    return f(ctx)
  },
  slots: {
    inject: (_, f) => f(),
    register(spec, render) {
      assert.equal(typeof render, 'function')
      renderActivity = render
      slots.push(spec)
    },
  },
  locale: {register: (id, dict) => locales.push({id, dict}), bind: () => key => key},
  shortcuts: {catalog: {getSnapshot: () => []}, register: s => shortcuts.push(s)},
  remote: {$mount: async info => { mounted = info; return () => {} }},
}
await installed('./client')
assert.deepEqual(modules.map(m => m.id), [pkg.name])
const client = modules[0].factory(name => {
  assert.ok(['react', 'react-dom'].includes(name), name)
  return {
    createElement: (_, props) => props,
    useState: value => [value, () => {}],
    useRef: current => ({current}),
    useSyncExternalStore: (_, read) => read(),
    useLayoutEffect() {},
  }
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
assert.equal(slots[0].priority, -10)
assert.deepEqual(mounted.descriptors.map(d => d.id), [pkg.name + '#dictation/listen'])
const listen = mounted.methods['dictation/listen']
assert.equal(listen.mode, 'stream')
assert.equal(listen.service, 'localDictation')
const signal = new AbortController().signal
const ticket = crypto.randomUUID()
const input = {sessionId: 'session', ticket}
assert.equal(listen.invoke({dictation: {listen(...args) {
  assert.deepEqual(args, ['session', ticket, signal])
  return 'stream'
}}}, input, signal), 'stream')
assert.equal(listen.uplink.codec.create().safeParse({audioEnd: true}).success, true)
assert.equal(listen.uplink.codec.create().safeParse({seq: 0, pcm: 'AAAA'}).success, false)

// Hold the preflight open. No network, microphone, or renderer is involved.
globalThis.Node = {DOCUMENT_POSITION_FOLLOWING: 4}
globalThis.MutationObserver = class { observe() {} disconnect() {} }
globalThis.CSS = {highlights: new Map()}
let pending
globalThis.fetch = (_, {signal}) => new Promise((_, reject) => {
  pending = signal
  signal.addEventListener('abort', () => reject(signal.reason), {once: true})
})
const store = {getSnapshot: () => ({status: 'idle'}), subscribe: () => () => {}}
ctx.modelDirectories = {directoryFor: () => ({store, load: async () => {}})}
const editor = Object.assign(new EventTarget(), {
  contains: el => el === editor, isContentEditable: true, isConnected: true, childNodes: [], closest: () => null,
})
document.activeElement = editor
const modelSlot = {}
const modelButton = Object.assign(new EventTarget(), {closest: s => s === 'button' ? modelButton : s.includes('[data-slot]') ? modelSlot : null})
const send = Object.assign(new EventTarget(), {
  closest: s => s === 'button' ? send : null, contains: el => el === send,
  setAttribute(key) { this.blocked = key },
  removeAttribute(key) { assert.equal(key, this.blocked); this.blocked = null },
})
const action = {closest: () => null, contains: () => false,
  compareDocumentPosition: el => el === send ? 4 : 2}
const search = {type: 'search', closest: () => null}
const card = {contains: el => [editor, search, modelSlot, modelButton, send].includes(el), querySelector: () => editor,
  querySelectorAll: selector => selector === 'button[type=button][aria-label][aria-busy]' ? [modelButton, send] : []}
const control = renderActivity({sessionId: 'session', locked: false,
  useInput: select => select({phase: 'plain', draftRev: 0, attachmentIds: []}),
  inputActions: {captureInsertion: () => ({start: 0, end: 0, draftRev: 0})}})
control.anchor.current = {closest: selector => selector === '.ds-voice' ? action : card}
// A focused popover can disappear when the host gives dictation the activity slot.
document.body = {}
document.hasFocus = () => true
let frame
globalThis.requestAnimationFrame = f => { frame = f }
editor.focus = () => { document.activeElement = editor }
const closing = {isConnected: true}
document.activeElement = closing
const starting = control.toggle()
closing.isConnected = false
document.activeElement = document.body
frame()
assert.equal(document.activeElement, editor, 'restore focus when the old control disappears')
assert.equal(send.blocked, 'data-dictation-blocked')
function allowed(type, target, key, repeat = false, extra = {}) {
  const event = Object.assign(new Event(type, {cancelable: true}), {key, repeat, ...extra})
  Object.defineProperty(event, 'target', {value: target})
  return window.dispatchEvent(event)
}
assert.equal(allowed('click', send), false)
assert.equal(allowed('click', modelButton), true)
document.activeElement = search
assert.equal(allowed('keydown', search, 'Escape'), true)
assert.equal(pending.aborted, false)
assert.equal(send.blocked, 'data-dictation-blocked')
document.activeElement = editor
assert.equal(allowed('keydown', editor, 'Escape'), false)
await starting
assert.ok(pending.aborted)
assert.equal(send.blocked, null)
assert.equal(allowed('click', send), true)

closing.isConnected = true
document.activeElement = closing
const preparing = control.toggle()
closing.isConnected = false
document.activeElement = search
frame()
assert.equal(document.activeElement, search, 'do not steal focus from another control')
document.activeElement = editor
assert.equal(allowed('keydown', modelButton, 'Enter'), true)
assert.equal(allowed('keydown', send, 'Enter'), false)
allowed('keyup', send, 'Enter')
assert.equal(pending.aborted, false)
assert.equal(allowed('keydown', editor, 'Enter'), false)
assert.ok(pending.aborted, 'Enter must cancel preflight')
await preparing
allowed('keyup', editor, 'Shift')
assert.equal(allowed('keydown', search, 'Enter', true), true)
assert.equal(allowed('keydown', modelButton, 'Enter', true), true)
assert.equal(allowed('keydown', send, 'Enter', true), false)
assert.equal(allowed('keydown', editor, 'Enter', true), false)
allowed('keyup', editor, 'Enter')
assert.equal(allowed('keydown', editor, 'Enter'), true)

// Defer only permission. Drive the installed key listeners and the real capture cleanup.
const asked = Promise.withResolvers(), permission = Promise.withResolvers()
let stopped = 0, closed = 0
globalThis.AudioContext = class {
  audioWorklet = {addModule: async () => {}}
  async close() { closed++ }
}
Object.defineProperty(globalThis, 'navigator', {value: {mediaDevices: {
  getUserMedia() { asked.resolve(); return permission.promise },
}}})
globalThis.fetch = async (_, {signal}) => {
  pending = signal
  return new Response(ticket)
}
store.getSnapshot = () => ({status: 'ready'})
ctx.remote.dictation = {listen: () => ({
  async *[Symbol.asyncIterator]() { yield {type: 'ready', protocol: 5, window: 5} },
  send() {}, dispose() {},
})}
const waiting = control.toggle()
await Promise.race([asked.promise, waiting.then(() => assert.fail('permission not requested'))])
for (const extra of [{isComposing: true}, {keyCode: 229}])
  assert.equal(allowed('keydown', editor, 'Enter', false, extra), true)
assert.equal(allowed('keydown', search, 'Enter'), true)
assert.equal(pending.aborted, false)
assert.equal(allowed('keydown', editor, 'Enter'), false)
assert.ok(pending.aborted, 'Enter must cancel pending permission')
assert.equal(send.blocked, null)
assert.equal(allowed('keydown', editor, 'Enter', true), false)
permission.resolve({getTracks: () => [{stop() { stopped++ }}]})
await waiting
assert.deepEqual([stopped, closed], [1, 1])
assert.equal(allowed('keydown', editor, 'Enter', true), false)
allowed('keyup', editor, 'Enter')
assert.equal(allowed('keydown', editor, 'Enter'), true)
