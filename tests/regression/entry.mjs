// Load the actual npm archive with stand-ins for DSH, React and the browser.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const pkg = JSON.parse(readFileSync('package.json'))
const installed = name => import(pathToFileURL(resolve(pkg.exports[name])).href)
const slots = [], locales = [], shortcuts = [], modules = []
const remoteEvents = new Map()
const capture = new EventTarget(), bubble = new EventTarget()
const phase = opts => opts === true || opts?.capture ? capture : bubble
let Button
globalThis.location = new URL('http://127.0.0.1/')
globalThis.window = {
  __ModuleLoader__: {load: spec => modules.push(spec)},
  addEventListener: (type, fn, opts) => phase(opts).addEventListener(type, fn, opts),
  removeEventListener: (type, fn, opts) => phase(opts).removeEventListener(type, fn, opts),
}
globalThis.document = Object.assign(new EventTarget(), {
  querySelectorAll: () => [], createElement: () => ({dataset: {}, remove() {}}),
  head: {append() {}, appendChild() {}},
})
const ctx = {
  effect: f => f(), on() {}, inject: (_, f) => f(ctx),
  slots: {
    inject: (_, f) => f(),
    register(spec, render) {
      assert.equal(typeof render, 'function')
      slots.push(spec)
      Button = render
    },
  },
  locale: {register: (id, dict) => locales.push({id, dict}), bind: () => key => key},
  shortcuts: {register: s => shortcuts.push(s)},
  remote: {
    $mount: async () => () => {},
    $on(event, listener) {
      const listeners = remoteEvents.get(event) ?? new Set()
      listeners.add(listener)
      remoteEvents.set(event, listeners)
      return () => listeners.delete(listener)
    },
  },
}
await installed('./client')
assert.deepEqual(modules.map(m => m.id), [pkg.name])
const effects = []
const react = {
  createElement: (type, props, ...children) => ({type, props: {...props, children}}),
  createPortal: element => element, useRef: current => ({current}),
  useState: initial => [initial, () => {}], useSyncExternalStore: (_, read) => read(),
  useLayoutEffect: effect => effects.push(effect),
}
const client = modules[0].factory(name => {
  assert.ok(['react', 'react-dom'].includes(name), name)
  return react
})
await client.apply(ctx)
assert.deepEqual(locales.map(x => x.id), [pkg.name])
assert.equal(remoteEvents.get('api-session/removed')?.size, 1)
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

// Exercise the listeners registered by the installed activity and its portal.
globalThis.MutationObserver = globalThis.ResizeObserver = class {observe() {} disconnect() {}}
globalThis.CSS = {highlights: new Map()}
window.Highlight = class {}
globalThis.innerWidth = 1000
ctx.shortcuts.catalog = {getSnapshot: () => []}
ctx.modelDirectories = {directoryFor: () => ({store: {getSnapshot: () => ({status: 'ready'})}})}
const editor = Object.assign(new EventTarget(), {
  isContentEditable: true, isConnected: true, childNodes: [], closest: () => null,
  contains: el => el === editor,
})
const card = {
  contains: editor.contains, querySelector: () => editor, querySelectorAll: () => [],
  getBoundingClientRect: () => ({top: 200}),
}
const action = {contains: () => false, closest: () => null}
const search = {type: 'text', tagName: 'INPUT', closest: s => s.includes('input') ? search : null}
function activity() {
  document.activeElement = editor
  let view = Button({
    t: key => key, sessionId: 'test', locked: false,
    useInput: read => read({phase: 'plain', draftRev: 0, attachmentIds: []}),
    inputActions: {captureInsertion: () => ({start: 0, end: 0, draftRev: 0})},
  })
  while (typeof view.type === 'function' && !('anchor' in view.props)) view = view.type(view.props)
  view.props.anchor.current = {
    closest: sel => sel === '.ds-voice' ? action : card,
    getBoundingClientRect: () => ({right: 300}),
  }
  return view
}
function escape(target, handle = () => {}, {prevented, ...props} = {}) {
  document.activeElement = target
  const e = Object.assign(new Event('keydown', {bubbles: true, cancelable: true}), {key: 'Escape'}, props)
  Object.defineProperty(e, 'target', {value: target})
  if (prevented) e.preventDefault()
  capture.dispatchEvent(e)
  if (!e.cancelBubble) handle(e)
  if (!e.cancelBubble) bubble.dispatchEvent(e)
  return e.defaultPrevented
}
function checkForeground(t) {
  // RC.1 clears the search during propagation without preventing the event.
  search.value = 'x'
  escape(search, () => { search.value = '' })
  assert.equal(search.value, '')
  const other = {isContentEditable: true, closest: () => null}
  let exited = false
  escape(other, e => { exited = true; e.stopPropagation() })
  assert.ok(exited)
  // RC.1 GoalBar cancels by unmounting InlineEditor without preventing Escape.
  const inline = {
    value: 'x', isConnected: true, closest: sel => sel.includes('textarea') ? inline : null,
  }
  const prevented = escape(inline, () => { inline.isConnected = false })
  assert.equal(inline.isConnected, false)
  assert.equal(prevented, false)
  // View Options keeps focus on a button without aria-expanded.
  const button = {closest: sel => sel.includes('button') ? button : null}
  let open = true
  const menu = {closest: () => null, checkVisibility: () => open}
  t.mock.method(document, 'querySelectorAll', sel => sel.includes('[role=menu]') ? [menu] : [])
  escape(button, e => { open = false; e.preventDefault() })
  assert.equal(open, false)
}

function start(t) {
  let pending
  t.mock.method(globalThis, 'fetch', (_, {signal}) => new Promise((_, reject) => {
    pending = signal
    signal.addEventListener('abort', () => reject(signal.reason), {once: true})
  }))
  const running = activity().props.toggle()
  t.after(() => {
    capture.dispatchEvent(new Event('pagehide'))
    return running
  })
  assert.equal(pending.aborted, false)
  return pending
}

test('V1 search clears before a separate draft Escape cancels startup', t => {
  const pending = start(t)
  checkForeground(t)
  escape(editor, undefined, {isComposing: true})
  escape(editor, undefined, {keyCode: 229})
  escape(editor, undefined, {prevented: true})
  assert.equal(pending.aborted, false)
  assert.ok(escape(editor))
  assert.ok(pending.aborted)
})

test('V1 visible candidates handle Escape, hidden candidates do not block undo', t => {
  let visible = true
  const list = {closest: () => null, checkVisibility: () => visible}
  t.mock.method(card, 'querySelectorAll', sel => sel.includes('[role=listbox]') ? [list] : [])
  const pending = start(t)
  let closed = false
  escape(editor, e => { closed = true; e.preventDefault() })
  assert.ok(closed)
  assert.equal(pending.aborted, false)
  visible = false
  assert.ok(escape(editor))
  assert.ok(pending.aborted)
})

test('V2 search leaves the download panel open until its own Escape', t => {
  let dismissed = 0
  const view = activity()
  const controls = view.type({...view.props, setup: {kind: 'download'}, dismiss: () => dismissed++})
  const panel = controls.props.children.at(-1)
  const popup = panel.type(panel.props)
  effects.length = 0
  const portal = popup.type(popup.props)
  assert.equal(portal.props.role, 'dialog')
  const el = portal.props.ref.current = {
    style: {}, offsetWidth: 100, offsetHeight: 80, querySelector: () => null,
    contains: node => node === el, closest: sel => sel.includes('[role=dialog]') ? el : null,
  }
  for (const effect of effects) t.after(effect())
  checkForeground(t)
  const dialog = {closest: sel => sel.includes('[role=dialog]') ? dialog : null}
  let closed = false
  escape(dialog, e => { closed = true; e.preventDefault() })
  assert.ok(closed)
  assert.equal(dismissed, 0)
  assert.ok(escape(el))
  assert.equal(dismissed, 1)
})
