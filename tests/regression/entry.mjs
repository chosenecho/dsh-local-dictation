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
let Button, Settings
globalThis.Node ??= {DOCUMENT_POSITION_FOLLOWING: 4}
globalThis.Range = class { setStart(node, offset) { this.a = offset } setEnd(node, offset) { this.b = offset } }
globalThis.Highlight = class extends Array {}
const localStorageData = new Map()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: key => localStorageData.has(key) ? localStorageData.get(key) : null,
    setItem: (key, value) => localStorageData.set(key, String(value)),
    removeItem: key => localStorageData.delete(key),
  },
})
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    mediaDevices: {getUserMedia: async () => { throw Error('getUserMedia not configured') }},
  },
})
let captureTracks = []
globalThis.AudioContext = class {
  audioWorklet = {addModule: async () => {}}
  destination = {}
  async close() {} async resume() {}
  createMediaStreamSource() { return {connect: target => target, disconnect() {}} }
}
globalThis.AudioWorkletNode = class {
  constructor() {
    this.port = {
      onmessage: null, close() {},
      postMessage: message => {
        if (message === 'flush') queueMicrotask(() => this.port.onmessage?.({data: null}))
      },
    }
  }
  connect(target) { return target }
  disconnect() {}
}
URL.createObjectURL ??= () => 'blob:test'
URL.revokeObjectURL ??= () => {}
let currentSelection = null
globalThis.location = new URL('http://127.0.0.1/')
globalThis.window = {
  __ModuleLoader__: {load: spec => modules.push(spec)},
  addEventListener: (type, fn, opts) => phase(opts).addEventListener(type, fn, opts),
  removeEventListener: (type, fn, opts) => phase(opts).removeEventListener(type, fn, opts),
  Highlight: globalThis.Highlight,
  getSelection: () => currentSelection,
}
globalThis.document = Object.assign(new EventTarget(), {
  activeElement: null, body: {},
  querySelectorAll: () => [], createElement: () => ({dataset: {}, textContent: '', remove() {}}),
  head: {append() {}, appendChild() {}},
})
const ctx = {
  effect: f => f(), on() {}, inject: (_, f) => f(ctx),
  slots: {
    inject: (_, f) => f(),
    register(spec, render) {
      assert.equal(typeof render, 'function')
      slots.push(spec)
      if(spec.name==='plugins.bundle.config') Settings=render
      else Button = render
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
let activeHooks = null
function createHooks() {
  const slots = []
  let index = 0, pending = []
  return {
    begin() { index = 0; pending = [] },
    useRef(initial) {
      const i = index++
      if (!(i in slots)) slots[i] = {current: initial}
      return slots[i]
    },
    useState(initial) {
      const i = index++
      if (!(i in slots)) slots[i] = {value: typeof initial === 'function' ? initial() : initial}
      const slot = slots[i]
      return [slot.value, next => { slot.value = typeof next === 'function' ? next(slot.value) : next }]
    },
    useLayoutEffect(fn, deps) { pending.push({i: index++, fn, deps}) },
    end() {
      for (const {i, fn, deps} of pending) {
        const previous = slots[i]
        if (previous?.deps && deps && previous.deps.length === deps.length &&
            deps.every((dep, k) => Object.is(dep, previous.deps[k]))) continue
        previous?.cleanup?.()
        slots[i] = {deps, cleanup: fn()}
      }
    },
    unmount() {
      for (const slot of slots) {
        if (typeof slot?.cleanup === 'function') {
          try { slot.cleanup() } catch {}
          slot.cleanup = null
        }
      }
    },
  }
}
const react = {
  createElement: (type, props, ...children) => ({type, props: {...props, children}}),
  createPortal: element => element,
  useRef: initial => activeHooks ? activeHooks.useRef(initial) : {current: initial},
  useState: initial => activeHooks ? activeHooks.useState(initial) : [initial, () => {}],
  useSyncExternalStore: (_, read) => read(),
  useLayoutEffect: (effect, deps) => {
    if (activeHooks) activeHooks.useLayoutEffect(effect, deps)
    else effects.push(effect)
  },
}
const client = modules[0].factory(name => {
  assert.ok(['react', 'react-dom'].includes(name), name)
  return react
})
await client.apply(ctx)
assert.deepEqual(locales.map(x => x.id), [pkg.name])
assert.equal(remoteEvents.get('api-session/removed')?.size, 1)
assert.deepEqual(Object.keys(locales[0].dict).sort(), 'de en es fr ja pt ru zh'.split(' '))
assert.deepEqual(slots.map(s => [s.name, s.locale]), [['plugins.bundle.config',pkg.name],['conversation.input.activity', pkg.name]])
assert.equal(slots[0].key,pkg.name)
const host = await installed('.')
assert.deepEqual(shortcuts.map(s => s.id), ['dictation.toggle'])
assert.deepEqual(shortcuts[0].defaults, {
  'desktop:windows': {code: 'KeyM', modifiers: ['primary']},
  'web:windows': {code: 'KeyM', modifiers: ['primary', 'shift']},
})
assert.ok(host.default.inject.includes('typert') && host.default.inject.includes('llm'))
assert.equal(typeof host.default.prototype.listen, 'function')

// Exercise the listeners registered by the installed activity and its portal.
globalThis.MutationObserver = globalThis.ResizeObserver = class {observe() {} disconnect() {} takeRecords() { return [] }}
globalThis.CSS = {highlights: new Map()}
window.Highlight = globalThis.Highlight
globalThis.innerWidth = 1000
ctx.shortcuts.catalog = {getSnapshot: () => []}
ctx.modelDirectories = {directoryFor: () => ({store: {subscribe: () => () => {}, getSnapshot: () => ({status: 'ready'})}})}
let readProjection = () => ({next: null})
const fakeSession = {
  getSnapshot: () => ({removed: false}), subscribe: () => () => {},
  projections: {faceOf: key => key === 'modelSelection' ? {getSnapshot: () => readProjection()} : {getSnapshot: () => undefined}},
}
const fakeBinding = {session: fakeSession}
ctx.sessions = {retain: () => ({binding: fakeBinding, release() {}}), binding: () => fakeBinding, subagentAddress: () => undefined}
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
let setupSubmitCalls = 0
function activity() {
  document.activeElement = editor
  let view = Button({
    t: key => key, sessionId: 'test', locked: false,
    useInput: read => read({phase: 'plain', draftRev: 0, attachmentIds: []}),
    inputActions: {
      captureInsertion: () => ({start: 0, end: 0, draftRev: 0}),
      submit: () => { setupSubmitCalls++ },
    },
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
  assert.equal(setupSubmitCalls, 0)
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
  assert.equal(setupSubmitCalls, 0)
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
  assert.equal(setupSubmitCalls, 0)
})

// --- Dictation lifecycle with a scripted Host stream ---

const tick = () => new Promise(resolve => setImmediate(resolve))
async function settle() { await tick(); await tick() }
async function until(predicate, label = 'condition') {
  for (let i = 0; i < 400; i++) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw Error('Timed out waiting for ' + label)
}
function keyEvent(type, {key, target, repeat = false}) {
  const e = Object.assign(new Event(type, {bubbles: true, cancelable: true}), {
    key, code: key, repeat, isComposing: false,
    keyCode: key === 'Escape' ? 27 : key === 'Enter' ? 13 : 0,
  })
  Object.defineProperty(e, 'target', {value: target})
  return e
}
// Chat view stand-in. DSH stores chat nodes oldest to newest; the installed
// activity walks them backwards through useConversation to find recent Q&A.
function userNode(text, visibility) {
  const node = {kind: 'user', data: {content: [{type: 'text', text}]}}
  if (visibility !== undefined) node.visibility = visibility
  return node
}
function answerNode(text, visibility, status = 'settled') {
  const node = {kind: 'assistant-step', data: {status, blocks: [{kind: 'text', text}]}}
  if (visibility !== undefined) node.visibility = visibility
  return node
}
function createSessionFixture(id, {initial = '左旧右', start = initial.length, end = start, attachments = [], chat = []} = {}) {
  const node = {nodeType: 3, data: initial, get length() { return this.data.length }}
  const editor = Object.assign(new EventTarget(), {
    isContentEditable: true, isConnected: true, childNodes: [node], focusCalls: 0,
    contains: el => el === editor || el === node,
    closest: () => null,
    focus() { editor.focusCalls++; document.activeElement = editor },
  })
  let rev = 0
  let span = {start, end}
  const writes = []
  const sends = {user: 0, blocked: 0, plugin: 0}
  const actions = {
    captureInsertion: () => ({...span, draftRev: rev}),
    insertText(text, {start: from, end: to, draftRev}) {
      assert.equal(draftRev, rev)
      assert.ok(Number.isSafeInteger(from) && Number.isSafeInteger(to) && from >= 0 && to <= node.length && from <= to)
      writes.push({text, start: from, end: to})
      node.data = node.data.slice(0, from) + text + node.data.slice(to)
      rev++
      return true
    },
    // inputActions.submit() is the host's programmatic send path.
    submit() { sends.plugin++ },
  }
  const sendAttrs = new Map()
  const sendButton = Object.assign(new EventTarget(), {
    contains: el => el === sendButton,
    setAttribute: (key, value) => sendAttrs.set(key, value),
    removeAttribute: key => sendAttrs.delete(key),
    getAttribute: key => sendAttrs.get(key) ?? null,
    hasAttribute: key => sendAttrs.has(key),
    closest: sel => sel.includes('button') ? sendButton : null,
  })
  // Programmatic clicks or dispatched clicks count as plugin-initiated sends.
  const dispatchSend = sendButton.dispatchEvent.bind(sendButton)
  sendButton.click = () => { sends.plugin++ }
  sendButton.dispatchEvent = (...args) => { sends.plugin++; return dispatchSend(...args) }
  const card = {
    contains: el => el === editor || el === sendButton || el === card,
    querySelector: sel => sel.includes('contenteditable') ? editor : null,
    querySelectorAll: sel => sel.includes('button[aria-busy]') ? [sendButton] : [],
    getBoundingClientRect: () => ({top: 200, bottom: 300, left: 0, right: 300, width: 300, height: 100}),
  }
  const action = {
    contains: el => el === action,
    closest: () => null,
    compareDocumentPosition: () => globalThis.Node.DOCUMENT_POSITION_FOLLOWING,
  }
  const anchor = {
    closest: sel => sel === '.ds-voice' ? action : sel === '[data-composer-card]' ? card : null,
    contains: el => el === editor || el === sendButton,
    getBoundingClientRect: () => ({right: 300, top: 200}),
  }
  const cursor = {
    isCollapsed: true, anchorNode: node, anchorOffset: 0, sets: [],
    setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset) {
      cursor.sets.push([anchorNode, anchorOffset, focusNode, focusOffset])
      cursor.isCollapsed = anchorNode === focusNode && anchorOffset === focusOffset
    },
  }
  // Each slot receives the hook for its own session; undefined chat means the
  // conversation has no chat view yet.
  const conversation = {views: new Map()}
  if (chat !== null) conversation.views.set('chat', {nodes: new Map(chat.map((item, index) => ['node-' + index, item]))})
  const fixture = {
    id, node, editor, actions, card, action, anchor, sendButton, sendAttrs, sends, cursor, writes,
    attachments, phase: 'plain', locked: false, unmounted: false, view: null, conversation,
    activate() { document.activeElement = editor; currentSelection = cursor; return fixture },
    clickSend() {
      const event = new Event('click', {bubbles: true, cancelable: true})
      Object.defineProperty(event, 'target', {value: sendButton})
      capture.dispatchEvent(event)
      const sent = !event.cancelBubble && !event.defaultPrevented
      if (sent) sends.user++
      else sends.blocked++
      return {event, sent}
    },
    enterSend() {
      const event = keyEvent('keydown', {key: 'Enter', target: editor})
      capture.dispatchEvent(event)
      const sent = !event.cancelBubble && !event.defaultPrevented
      if (sent) sends.user++
      else sends.blocked++
      return {event, sent}
    },
    rev: () => rev,
    setArc(startAt, endAt) { span = {start: startAt, end: endAt} },
    externalEdit(text) { rev++; if (text !== undefined) node.data = text },
    props() {
      return {
        t: key => key, sessionId: id, locked: fixture.locked, onActiveChange: () => {},
        useInput: read => read({phase: fixture.phase, draftRev: rev, attachmentIds: fixture.attachments}),
        inputActions: actions,
        useConversation: select => select(conversation),
      }
    },
  }
  return fixture
}
function createHooksInstance(mount) {
  const hooks = createHooks()
  const children = []
  function trim(depth) {
    while (children.length > depth) children.pop().hooks.unmount()
  }
  const instance = {
    hooks, fixture: mount, view: null, unmounted: false,
    render() {
      const previous = activeHooks
      activeHooks = hooks
      hooks.begin()
      let view
      try {
        view = Button(mount.props())
        let depth = 0
        while (typeof view.type === 'function' && !('anchor' in view.props)) {
          if (children[depth]?.type !== view.type) {
            trim(depth)
            children.push({type: view.type, hooks: createHooks()})
          }
          activeHooks = children[depth++].hooks
          activeHooks.begin()
          view = view.type(view.props)
        }
        trim(depth)
      } finally {
        activeHooks = previous
      }
      mount.view = view
      view.props.anchor.current = mount.anchor
      activeHooks = hooks
      try {
        for (const child of [...children].reverse()) child.hooks.end()
        hooks.end()
      } finally { activeHooks = previous }
      return view
    },
    unmount() {
      if (instance.unmounted) return
      hooks.unmount()
      trim(0)
      instance.unmounted = true
      mount.unmounted = true
      mount.anchor.current = null
    },
  }
  instance.render()
  return instance
}
function mountSession(fixture) {
  return createHooksInstance(fixture)
}
// Several scenarios can share a test. Each cleanup restores the original host.
const initialHost = {sessions: ctx.sessions, directories: ctx.modelDirectories,
  dictation: ctx.remote.dictation, fetch: globalThis.fetch, devices: navigator.mediaDevices}
function setupDictation(t, {route = null, approvals = []} = {}) {
  // Earlier download/consent tests delete the global to isolate themselves.
  if (!globalThis.localStorage) Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, writable: true,
    value: {
      getItem: key => localStorageData.has(key) ? localStorageData.get(key) : null,
      setItem: (key, value) => localStorageData.set(key, String(value)),
      removeItem: key => localStorageData.delete(key),
    },
  })
  globalThis.CSS.highlights.clear()
  captureTracks = []
  for (const key of [...localStorageData.keys()]) localStorageData.delete(key)
  if (route) localStorageData.set('dsh-local-dictation:editing:v1:' + JSON.stringify([route.provider, route.model]), '1')
  for (const key of approvals) localStorageData.set(key, '1')
  const state = {streams: [], retained: new Map(), holds: 0, modelStores: new Map(), tickets: 0, retainCalls: []}
  globalThis.fetch = async (url, options = {}) => {
    assert.equal(url, '/dictation/local?sessionId=' + encodeURIComponent(state.startingSession))
    if (options.signal?.aborted) throw options.signal.reason ?? Error('aborted')
    return {status: 200, ok: true, headers: {get: () => null}, text: async () => 'ticket-' + (++state.tickets)}
  }
  Object.defineProperty(globalThis.navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        const track = {
          readyState: 'live', stops: 0,
          stop() { track.stops++; track.readyState = 'ended' },
        }
        captureTracks.push(track)
        return {getTracks: () => [track], getAudioTracks: () => [track]}
      },
    },
  })
  const selections = new Map()
  state.route = route
  state.primary = {provider: 'chat', model: 'primary'}
  ctx.sessions = {
    binding: id => ({session: {projections: {faceOf: key => {
      assert.equal(key, 'modelSelection')
      return {getSnapshot: () => ({next: selections.get(id) ?? null})}
    }}}}),
    subagentAddress: sessionId => sessionId,
    retain(sessionId, options) {
      let record = state.retained.get(sessionId)
      if (!record) {
        record = {holds: 0, listeners: new Set(), removed: false}
        state.retained.set(sessionId, record)
      }
      record.holds++
      state.holds++
      state.retainCalls.push({sessionId, options})
      const session = {
        subscribe(fn) { record.listeners.add(fn); return () => record.listeners.delete(fn) },
        getSnapshot: () => ({removed: record.removed}),
      }
      let released = false
      return {
        binding: {session},
        release() {
          if (released) return
          released = true
          record.holds--
          state.holds--
        },
      }
    },
  }
  ctx.modelDirectories = {
    directoryFor(sessionId) {
      let record = state.modelStores.get(sessionId)
      if (!record) {
        const listeners = new Set()
        let snapshot = route
          ? {status: 'ready', routable: true, pending: false, current: {provider: route.provider, model: route.model}}
          : {status: 'ready', routable: false, pending: false, current: null}
        record = {
          select(next) {
            selections.set(sessionId, next)
            this.setSnapshot({...snapshot, current: next})
          },
          setSnapshot(next) {
            snapshot = next
            for (const fn of [...listeners]) fn()
          },
          api: {
            store: {
              getSnapshot: () => snapshot,
              subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
            },
            load: async () => {},
          },
        }
        state.modelStores.set(sessionId, record)
      }
      return record.api
    },
  }
  ctx.remote.dictation = {listen(sessionId, ticket, signal) {
    const queue = [], waiters = []
    let ended = false
    const stream = {
      sessionId, ticket, frames: [],
      get ended() { return ended },
      send(frame) {
        if (ended) throw Error('stream disposed')
        stream.frames.push(frame)
      },
      dispose() {
        if (ended) return
        ended = true
        while (waiters.length) waiters.shift()({done: true})
      },
      emit(event) {
        if (ended) throw Error('stream disposed')
        if (waiters.length) waiters.shift()({value: event, done: false})
        else queue.push(event)
      },
      [Symbol.asyncIterator]() {
        return {
          next() {
            if (queue.length) return Promise.resolve({value: queue.shift(), done: false})
            if (ended) return Promise.resolve({done: true})
            return new Promise(resolve => waiters.push(resolve))
          },
          return() { stream.dispose(); return Promise.resolve({done: true}) },
        }
      },
    }
    signal.addEventListener('abort', () => stream.dispose(), {once: true})
    state.streams.push(stream)
    return stream
  }}
  t.after(() => {
    capture.dispatchEvent(new Event('pagehide'))
    globalThis.fetch = initialHost.fetch
    ctx.sessions = initialHost.sessions
    ctx.modelDirectories = initialHost.directories
    ctx.remote.dictation = initialHost.dictation
    Object.defineProperty(navigator, 'mediaDevices', {configurable: true, value: initialHost.devices})
  })
  return state
}
async function emit(stream, event) {
  stream.emit(event)
  await settle()
}
async function beginDictation(state, fixture, instance) {
  fixture.activate()
  state.startingSession = fixture.id
  const previous = state.streams.filter(stream => stream.sessionId === fixture.id).length
  const sessionStreams = () => state.streams.filter(stream => stream.sessionId === fixture.id)
  const running = instance.render().props.toggle()
  running.catch(() => {})
  await until(() => sessionStreams().slice(previous).some(stream => !stream.ended), 'stream for ' + fixture.id)
  const stream = sessionStreams().slice(previous).filter(stream => !stream.ended).at(-1)
  await emit(stream, {type: 'ready', protocol: 6, primary: state.primary, route: state.route, window: 10})
  await until(() => instance.render().props.status === 'listening', 'listening in ' + fixture.id)
  return {stream, running}
}
async function stopFrom(view) {
  await view.props.toggle()
  await settle()
}

test('后台听写按启动会话归属：其他会话只显示停止并停止原轮，结果只回填原会话', async t => {
  const state = setupDictation(t)
  const A = createSessionFixture('A')
  const B = createSessionFixture('B', {initial: '乙草稿'})
  const a = mountSession(A)
  const {stream} = await beginDictation(state, A, a)
  await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '第一段'})
  assert.equal(A.node.data, '左旧右第一段')
  assert.equal(B.node.data, '乙草稿')
  assert.equal(state.streams.length, 1)

  B.activate()
  const b = mountSession(B)
  let viewB = b.render()
  assert.equal(viewB.props.background, true)
  assert.equal(viewB.props.status, 'listening')
  assert.equal(A.sendAttrs.has('data-dictation-blocked'), true)
  assert.equal(B.sendAttrs.has('data-dictation-blocked'), false)
  const blockedClick = A.clickSend()
  assert.equal(blockedClick.sent, false)
  assert.equal(blockedClick.event.defaultPrevented, true)
  assert.deepEqual(A.sends, {user: 0, blocked: 1, plugin: 0})
  const freeClick = B.clickSend()
  assert.equal(freeClick.sent, true)
  assert.equal(freeClick.event.defaultPrevented, false)
  const enterB = B.enterSend()
  assert.equal(enterB.sent, true)
  assert.equal(enterB.event.defaultPrevented, false)
  assert.deepEqual(B.sends, {user: 2, blocked: 0, plugin: 0})
  assert.deepEqual(A.sends, {user: 0, blocked: 1, plugin: 0})

  await stopFrom(viewB)
  await until(() => stream.frames.some(frame => 'stoppingAt' in frame), 'stoppingAt from B')
  await until(() => stream.frames.some(frame => frame.audioEnd === true), 'audioEnd after stop')
  assert.deepEqual(stream.frames.filter(frame => 'stoppingAt' in frame).length, 1)
  assert.equal(state.streams.length, 1)
  assert.equal(captureTracks.length, 1)
  assert.ok(captureTracks[0].stops >= 1)
  assert.equal(captureTracks[0].readyState, 'ended')
  assert.equal(A.node.data, '左旧右第一段')
  assert.equal(B.node.data, '乙草稿')

  await emit(stream, {type: 'commit', rev: 2, text: '第一段', reason: 'local'})
  await until(() => stream.ended, 'stream finished')
  viewB = b.render()
  const viewA = a.render()
  assert.equal(A.node.data, '左旧右第一段')
  assert.equal(A.writes.length, 1)
  assert.equal(B.node.data, '乙草稿')
  assert.equal(B.writes.length, 0)
  assert.equal(B.sendAttrs.has('data-dictation-blocked'), false)
  assert.equal(A.sendAttrs.has('data-dictation-blocked'), false)
  assert.equal(viewA.props.status, 'idle')
  assert.equal(viewB.props.status, 'idle')
  assert.ok(!viewB.props.background)
  assert.equal(viewA.props.restore, null)
  assert.equal(state.holds, 0)
  assert.equal(A.editor.focusCalls, 0)
  assert.equal(document.activeElement, B.editor)
  assert.deepEqual(A.sends, {user: 0, blocked: 1, plugin: 0})
  const clickAfter = A.clickSend()
  assert.equal(clickAfter.sent, true)
  assert.equal(clickAfter.event.defaultPrevented, false)
  assert.deepEqual(A.sends, {user: 1, blocked: 1, plugin: 0})
  assert.deepEqual(B.sends, {user: 2, blocked: 0, plugin: 0})
  a.unmount()
  b.unmount()
  await settle()
})

test('后台返回原会话：手改、同文新版本、替换附件、锁定或 sending 阶段都拒绝回填，保留原稿与焦点', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const raw = '改口含尾字'
  for (const [index, conflict] of ['handEdit', 'sameTextNewRevision', 'attachmentReplaced', 'locked', 'sendingPhase'].entries()) {
    const suffix = String(index)
    const A = createSessionFixture('A' + suffix)
    const B = createSessionFixture('B' + suffix, {initial: '乙草稿'})
    const a1 = mountSession(A)
    const {stream} = await beginDictation(state, A, a1)
    const startFrame = stream.frames.find(frame => 'provider' in frame)
    assert.deepEqual({provider: startFrame.provider, model: startFrame.model}, {provider: 'p', model: 'm'})
    a1.unmount()
    await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '改口'})
    await emit(stream, {type: 'partial', segment: 1, rev: 2, text: '含尾字'})
    assert.equal(A.node.data, '左旧右')
    assert.equal(A.writes.length, 0)
    assert.equal(CSS.highlights.size, 0)

    B.activate()
    const b = mountSession(B)
    assert.equal(b.render().props.background, true)
    await stopFrom(b.render())
    await until(() => stream.frames.some(frame => 'stoppingAt' in frame), 'stoppingAt')
    await emit(stream, {type: 'polishing', raw})
    await emit(stream, {type: 'commit', rev: 3, text: '整理稿', reason: 'polished'})
    await until(() => stream.ended, 'stream ended')
    assert.equal(A.node.data, '左旧右')
    assert.equal(state.holds, 1)

    if (conflict === 'handEdit') A.externalEdit('左手改右')
    else if (conflict === 'sameTextNewRevision') A.externalEdit()
    else if (conflict === 'attachmentReplaced') A.attachments = ['fixture-attachment']
    else if (conflict === 'locked') A.locked = true
    else A.phase = 'sending'

    assert.equal(document.activeElement, B.editor)
    assert.equal(A.editor.focusCalls, 0)
    const a2 = mountSession(A)
    await settle()
    await until(() => a2.render().props.error === 'error.draftChanged', 'conflict notice')
    const viewA = a2.render()
    assert.equal(A.node.data, conflict === 'handEdit' ? '左手改右' : '左旧右')
    assert.equal(A.writes.length, 0)
    assert.equal(viewA.props.restore, null)
    assert.equal(state.holds, 0)
    assert.equal(document.activeElement, B.editor)
    assert.equal(A.editor.focusCalls, 0)

    assert.equal(A.node.data, conflict === 'handEdit' ? '左手改右' : '左旧右')
    assert.equal(B.node.data, '乙草稿')
    assert.equal(document.activeElement, B.editor)
    assert.equal(A.editor.focusCalls, 0)
    assert.deepEqual(A.sends, {user: 0, blocked: 0, plugin: 0})
    assert.deepEqual(B.sends, {user: 0, blocked: 0, plugin: 0})
    a2.unmount()
    b.unmount()
    await settle()
    capture.dispatchEvent(new Event('pagehide'))
    await settle()
  }
})

for (const cause of ['disconnect', 'timeout', 'primary']) {
  for (const away of [false, true]) {
    test('整轮转写改为空后中断，原选区受保护 ' + cause + (away ? ' 后台' : ' 前台'), async t => {
      const state = setupDictation(t)
      const conflicts = away && cause === 'disconnect' ? ['none', 'edit', 'same', 'attachment', 'locked', 'sending'] : ['none']
      for (const conflict of conflicts) {
        const A = createSessionFixture('A-' + conflict, {start: 1, end: 2})
        const B = createSessionFixture('B-' + conflict, {initial: '乙草稿'})
        const a = mountSession(A)
        const {stream} = await beginDictation(state, A, a)
        await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '临时'})
        assert.equal(A.node.data, '左临时右')
        let b
        if (away) {
          a.unmount()
          B.activate()
          b = mountSession(B)
          assert.equal(b.render().props.background, true)
        }
        await emit(stream, {type: 'partial', segment: 0, rev: 2, text: ''})
        if (cause === 'disconnect') captureTracks.at(-1).onended()
        else if (cause === 'primary') state.modelStores.get(A.id).select({provider: 'chat', model: 'other'})
        else {
          const schedule = globalThis.setTimeout
          let expire
          const timer = t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => {
            if (ms !== 15000) return schedule(fn, ms, ...args)
            expire = fn
          })
          try { await stopFrom((b ?? a).render()) } finally { timer.mock.restore() }
          assert.equal(typeof expire, 'function')
          expire()
        }
        await until(() => stream.ended, 'interrupted stream')
        assert.equal(captureTracks.at(-1).readyState, 'ended')
        if (away) {
          assert.equal(A.node.data, '左临时右')
          assert.equal(state.holds, 1)
        }
        if (conflict === 'edit') A.externalEdit('左手改右')
        if (conflict === 'same') A.externalEdit()
        if (conflict === 'attachment') A.attachments = ['another']
        if (conflict === 'locked') A.locked = true
        if (conflict === 'sending') A.phase = 'sending'
        const view = away ? mountSession(A) : a
        await settle()
        const error = {disconnect: 'error.micDisconnected', timeout: 'error.finishTimeout', primary: 'error.modelChanged'}[cause]
        assert.equal(view.render().props.error, conflict === 'none' ? error : 'error.draftChanged')
        assert.equal(view.render().props.restore, null)
        assert.equal(state.holds, 0)
        const expected = conflict === 'none' ? '左旧右' : conflict === 'edit' ? '左手改右' : '左临时右'
        assert.equal(A.node.data, expected)
        assert.equal(A.writes.length, conflict === 'none' ? (away ? 2 : 3) : 1)
        if (away) {
          assert.equal(document.activeElement, B.editor)
          assert.equal(A.editor.focusCalls, 0)
        } else assert.deepEqual(A.cursor.sets.at(-1), [A.node, 1, A.node, 2])
        assert.equal(B.node.data, '乙草稿')
        assert.equal(B.writes.length, 0)
        assert.equal(CSS.highlights.size, 0)
        for (const card of [A, B]) assert.deepEqual(card.sends, {user: 0, blocked: 0, plugin: 0})
        view.unmount()
        b?.unmount()
        await settle()
      }
    })
  }
}

test('后台返回原会话：同版本只回填一次，恢复原文与空录恢复原选区', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const A = createSessionFixture('A', {initial: '左旧右', start: 1, end: 2})
  const a1 = mountSession(A)
  const {stream} = await beginDictation(state, A, a1)
  const startFrame = stream.frames.find(frame => 'provider' in frame)
  assert.deepEqual({provider: startFrame.provider, model: startFrame.model}, {provider: 'p', model: 'm'})
  await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '改口'})
  assert.equal(A.node.data, '左改口右')
  assert.deepEqual(A.writes.map(write => [write.text, write.start, write.end]), [['改口', 1, 2]])
  a1.unmount()
  await emit(stream, {type: 'partial', segment: 1, rev: 2, text: '含尾字'})
  assert.equal(A.node.data, '左改口右')

  const B = createSessionFixture('B', {initial: '乙草稿'})
  B.activate()
  const b = mountSession(B)
  assert.equal(b.render().props.background, true)
  await stopFrom(b.render())
  await until(() => stream.frames.some(frame => 'stoppingAt' in frame), 'stoppingAt')
  await until(() => stream.frames.some(frame => frame.audioEnd === true), 'audioEnd')
  await emit(stream, {type: 'polishing', raw: '改口含尾字'})
  await emit(stream, {type: 'commit', rev: 3, text: '整理稿', reason: 'polished'})
  await until(() => stream.ended, 'stream ended')
  assert.equal(A.node.data, '左改口右')
  assert.equal(state.holds, 1)

  assert.equal(document.activeElement, B.editor)
  assert.equal(A.editor.focusCalls, 0)
  const a2 = mountSession(A)
  await settle()
  await until(() => typeof a2.render().props.restore === 'function', 'restore action')
  const viewA = a2.render()
  assert.equal(document.activeElement, B.editor)
  assert.equal(A.editor.focusCalls, 0)
  assert.equal(A.node.data, '左整理稿右')
  assert.deepEqual(A.writes.map(write => [write.text, write.start, write.end]),
    [['改口', 1, 2], ['整理稿', 1, 3]])
  viewA.props.restore()
  assert.equal(A.node.data, '左改口含尾字右')
  assert.deepEqual(A.writes.map(write => [write.text, write.start, write.end]),
    [['改口', 1, 2], ['整理稿', 1, 3], ['改口含尾字', 1, 4]])
  assert.equal(a2.render().props.restore, null)
  assert.equal(state.holds, 0)
  assert.equal(B.node.data, '乙草稿')
  assert.equal(A.editor.focusCalls, 1)
  assert.equal(document.activeElement, A.editor)

  A.setArc(1, 2)
  const second = await beginDictation(state, A, a2)
  a2.unmount()
  await stopFrom(b.render())
  await until(() => second.stream.frames.some(frame => 'stoppingAt' in frame), 'second stoppingAt')
  await until(() => second.stream.frames.some(frame => frame.audioEnd === true), 'second audioEnd')
  await emit(second.stream, {type: 'done'})
  await until(() => second.stream.ended, 'empty stream ended')
  assert.equal(A.node.data, '左改口含尾字右')
  assert.equal(A.writes.length, 3)
  assert.equal(state.holds, 1)
  document.activeElement = A.editor
  currentSelection = A.cursor
  const a3 = mountSession(A)
  await settle()
  await until(() => a3.render().props.error === 'notice.noSpeech', 'empty notice')
  assert.equal(A.node.data, '左改口含尾字右')
  assert.equal(A.writes.length, 3)
  assert.deepEqual(A.cursor.sets.at(-1), [A.node, 1, A.node, 2])
  assert.equal(A.editor.focusCalls, 1)
  assert.equal(state.holds, 0)
  assert.deepEqual(A.sends, {user: 0, blocked: 0, plugin: 0})
  assert.deepEqual(B.sends, {user: 0, blocked: 0, plugin: 0})
  a3.unmount()
  b.unmount()
  await settle()
})

test('原会话手改立即停止写入且不被迟到结果覆盖，Esc 撤回本轮并恢复原选区', async t => {
  const state = setupDictation(t)
  const A = createSessionFixture('A', {initial: '左旧右', start: 1, end: 2})
  const a = mountSession(A)
  const first = await beginDictation(state, A, a)
  await emit(first.stream, {type: 'partial', segment: 0, rev: 1, text: '改口'})
  assert.equal(A.node.data, '左改口右')
  assert.equal(CSS.highlights.size, 1)
  const writesBefore = A.writes.length
  A.editor.dispatchEvent(new Event('beforeinput'))
  await settle()
  assert.equal(first.stream.ended, true)
  assert.equal(CSS.highlights.size, 0)
  assert.equal(state.holds, 0)
  assert.equal(A.sendAttrs.has('data-dictation-blocked'), false)
  A.externalEdit('左改口右已手改')
  assert.equal(A.node.data, '左改口右已手改')
  const viewA = a.render()
  assert.equal(viewA.props.restore, null)
  assert.equal(viewA.props.status, 'idle')
  assert.equal(A.writes.length, writesBefore)
  assert.deepEqual(A.sends, {user: 0, blocked: 0, plugin: 0})
  a.unmount()
  await settle()

  const B = createSessionFixture('B', {initial: '左旧右', start: 1, end: 2})
  const b = mountSession(B)
  const second = await beginDictation(state, B, b)
  await emit(second.stream, {type: 'partial', segment: 0, rev: 1, text: '改口'})
  assert.equal(B.node.data, '左改口右')
  assert.equal(escape(B.editor), true)
  await settle()
  await until(() => second.stream.ended, 'cancelled stream ended')
  assert.equal(B.node.data, '左旧右')
  assert.deepEqual(B.writes.map(write => [write.text, write.start, write.end]),
    [['改口', 1, 2], ['旧', 1, 3]])
  assert.deepEqual(B.cursor.sets.at(-1), [B.node, 1, B.node, 2])
  assert.equal(CSS.highlights.size, 0)
  assert.equal(state.holds, 0)
  assert.equal(B.sendAttrs.has('data-dictation-blocked'), false)
  const viewB = b.render()
  assert.equal(viewB.props.restore, null)
  assert.equal(viewB.props.status, 'idle')
  assert.equal(document.activeElement, B.editor)
  assert.equal(B.editor.focusCalls, 0)
  assert.deepEqual(B.sends, {user: 0, blocked: 0, plugin: 0})
  b.unmount()
  await settle()
})

test('发送保护只拦截原会话：Enter 停止，按住跨定稿不穿透，其他键松开不清保护', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const A = createSessionFixture('A')
  const a = mountSession(A)
  const {stream} = await beginDictation(state, A, a)
  const startFrame = stream.frames.find(frame => 'provider' in frame)
  assert.deepEqual({provider: startFrame.provider, model: startFrame.model}, {provider: 'p', model: 'm'})
  await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '改口'})
  assert.equal(A.node.data, '左旧右改口')
  assert.equal(A.sendAttrs.has('data-dictation-blocked'), true)
  const blockedClick = A.clickSend()
  assert.equal(blockedClick.sent, false)
  assert.equal(blockedClick.event.defaultPrevented, true)
  assert.deepEqual(A.sends, {user: 0, blocked: 1, plugin: 0})

  const enter = A.enterSend()
  assert.equal(enter.sent, false)
  assert.equal(enter.event.defaultPrevented, true)
  assert.deepEqual(A.sends, {user: 0, blocked: 2, plugin: 0})
  await until(() => stream.frames.some(frame => 'stoppingAt' in frame), 'stoppingAt')
  await until(() => stream.frames.some(frame => frame.audioEnd === true), 'audioEnd')
  const repeatWhileDraining = keyEvent('keydown', {key: 'Enter', target: A.editor, repeat: true})
  capture.dispatchEvent(repeatWhileDraining)
  assert.equal(repeatWhileDraining.defaultPrevented, true)

  await emit(stream, {type: 'polishing', raw: '改口含尾字'})
  await emit(stream, {type: 'commit', rev: 2, text: '整理稿', reason: 'polished'})
  await until(() => stream.ended, 'stream ended')
  assert.equal(A.node.data, '左旧右整理稿')
  assert.equal(A.sendAttrs.has('data-dictation-blocked'), false)
  assert.deepEqual(A.sends, {user: 0, blocked: 2, plugin: 0})
  const freeClick = A.clickSend()
  assert.equal(freeClick.sent, true)
  assert.equal(freeClick.event.defaultPrevented, false)
  assert.deepEqual(A.sends, {user: 1, blocked: 2, plugin: 0})

  const repeatAfterFinal = keyEvent('keydown', {key: 'Enter', target: A.editor, repeat: true})
  capture.dispatchEvent(repeatAfterFinal)
  assert.equal(repeatAfterFinal.defaultPrevented, true)
  const shiftUp = keyEvent('keyup', {key: 'Shift', target: A.editor})
  capture.dispatchEvent(shiftUp)
  const repeatAfterShift = keyEvent('keydown', {key: 'Enter', target: A.editor, repeat: true})
  capture.dispatchEvent(repeatAfterShift)
  assert.equal(repeatAfterShift.defaultPrevented, true)
  const enterUp = keyEvent('keyup', {key: 'Enter', target: A.editor})
  capture.dispatchEvent(enterUp)
  const repeatReleased = keyEvent('keydown', {key: 'Enter', target: A.editor, repeat: true})
  capture.dispatchEvent(repeatReleased)
  assert.equal(repeatReleased.defaultPrevented, false)
  assert.equal(A.writes.length, 2)
  assert.deepEqual(A.sends, {user: 1, blocked: 2, plugin: 0})
  a.unmount()
  await settle()
})

test('整理路由固定在启动会话与模型：目录加载不误停，其他会话换模型不影响，原会话确认换模型则结束', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const A = createSessionFixture('A')
  const a = mountSession(A)
  const {stream} = await beginDictation(state, A, a)
  const startFrame = stream.frames.find(frame => 'provider' in frame)
  assert.deepEqual({provider: startFrame.provider, model: startFrame.model}, {provider: 'p', model: 'm'})
  assert.ok(startFrame.context.startsWith('左旧右｜'))
  await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '保留'})
  assert.equal(A.node.data, '左旧右保留')
  const original = state.modelStores.get('A')
  ctx.modelDirectories.directoryFor('B')
  const other = state.modelStores.get('B')
  await settle()
  original.setSnapshot({status: 'loading', routable: false, pending: false, current: null})
  other.select({provider: 'q', model: 'other'})
  await settle()
  assert.equal(stream.ended, false)
  assert.equal(a.render().props.status, 'listening')
  assert.ok(!stream.frames.some(frame => frame.useOriginal))
  original.setSnapshot({status: 'ready', routable: true, pending: false, current: {provider: 'p', model: 'm2'}})
  await settle()
  assert.equal(stream.ended, false, 'global default drift is not an explicit selection')
  original.select({provider: 'p', model: 'm2'})
  await settle()
  await until(() => stream.ended, 'model change ended stream')
  assert.equal(A.node.data, '左旧右保留')
  assert.equal(CSS.highlights.size, 0)
  assert.equal(A.sendAttrs.has('data-dictation-blocked'), false)
  assert.equal(state.holds, 0)
  const viewA = a.render()
  assert.equal(viewA.props.error, 'error.modelChanged')
  assert.equal(viewA.props.restore, null)
  assert.equal(viewA.props.status, 'idle')
  assert.ok(!stream.frames.some(frame => frame.useOriginal))
  assert.deepEqual(A.sends, {user: 0, blocked: 0, plugin: 0})
  a.unmount()
  await settle()
})

test('删除原会话或页面退出释放录音、草稿观察与保留引用，已收到的文字留下', async t => {
  for (const mode of ['sessionRemoved', 'pagehide']) {
    const state = setupDictation(t)
    const A = createSessionFixture('A')
    const a = mountSession(A)
    const {stream} = await beginDictation(state, A, a)
    await emit(stream, {type: 'partial', segment: 0, rev: 1, text: '保留'})
    assert.equal(A.node.data, '左旧右保留')
    assert.equal(CSS.highlights.size, 1)
    assert.equal(state.holds, 1)
    if (mode === 'sessionRemoved') {
      const record = state.retained.get(A.id)
      record.removed = true
      for (const fn of [...record.listeners]) fn()
    } else {
      capture.dispatchEvent(new Event('pagehide'))
    }
    await settle()
    assert.equal(stream.ended, true)
    assert.equal(state.holds, 0)
    assert.equal(CSS.highlights.size, 0)
    assert.equal(A.sendAttrs.has('data-dictation-blocked'), false)
    assert.equal(A.node.data, '左旧右保留')
    assert.equal(captureTracks[0].readyState, 'ended')
    assert.equal(a.render().props.status, 'idle')
    assert.deepEqual(A.sends, {user: 0, blocked: 0, plugin: 0})
    a.unmount()
    await settle()
  }
})

// Keep the installed button's state across renders, without mounting a browser.
function renderButton(t) {
  const state = []
  let cursor = 0
  t.mock.method(react, 'useState', initial => {
    const index = cursor++
    if (!(index in state)) state[index] = initial
    return [state[index], value => { state[index] = value }]
  })
  return () => { cursor = 0; return activity().props }
}

for (const outcome of ['cancel', 'failed', 'done']) {
  test(`First download and cleanup authorization: ${outcome}`, async t => {
    const render = renderButton(t)
    const route = {provider: 'test-provider', model: '整理 B'}
    const calls = [], saved = new Map()
    globalThis.localStorage = {getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v)}
    t.after(() => { delete globalThis.localStorage })
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const action = options.headers['X-Dictation-Model']
      calls.push(action)
      if (action === 'download') return new Response(JSON.stringify({[outcome]: true}) + '\n')
      assert.equal(url, '/dictation/local?sessionId=test')
      return new Response('615000000', {status: 428, headers: {
        'X-Dictation-Route': encodeURIComponent(JSON.stringify(route)),
      }})
    })
    await render().toggle()
    const view = render()
    assert.equal(view.setup.kind, 'install')
    assert.equal(view.setup.mb, 615)
    assert.equal(view.setup.model, 'test-provider / 整理 B')
    assert.equal(saved.size, 0)
    if (outcome === 'cancel') view.dismiss()
    else await view.confirm()
    assert.deepEqual(calls, outcome === 'cancel' ? ['check'] : ['check', 'download'])
    assert.deepEqual([...saved], outcome === 'done' ? [['dsh-local-dictation:editing:v1:["test-provider","整理 B"]','1']] : [])
    assert.equal(render().setup, null)
  })
}

test('Changing provider during confirmation requires new consent before capture or context', async t => {
  const render = renderButton(t), saved = new Map(), sent = []
  const primary = {provider: 'chat', model: 'A'}
  const providers = ['one', 'two']
  globalThis.localStorage = {getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v)}
  t.after(() => { delete globalThis.localStorage; delete ctx.remote.dictation })
  t.mock.method(globalThis, 'fetch', async () => new Response('ticket'))
  t.mock.method(ctx.modelDirectories, 'directoryFor', () => ({store: {
    subscribe: () => () => {}, getSnapshot: () => ({status: 'ready', routable: true, current: primary}),
  }}))
  ctx.remote.dictation = {listen: () => ({
    send: frame => sent.push(frame),
    async *[Symbol.asyncIterator]() {
      yield {type: 'ready', protocol: 6, primary, route: {provider: providers.shift(), model: 'B'}}
    },
  })}
  await render().toggle()
  assert.equal(render().setup.model, 'one / B')
  await render().confirm()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(render().setup.model, 'two / B')
  render().dismiss()
  assert.deepEqual([...saved.keys()], ['dsh-local-dictation:editing:v1:["one","B"]'])
  assert.deepEqual(sent, [])
})

test('Changing effort or failing to switch keeps B, confirmed main change interrupts', async t => {
  const render = renderButton(t), sent = [], aborted = []
  const primary = {provider: 'chat', model: 'A'}, route = {provider: 'helper', model: 'B'}
  const changed = {...primary, model: 'C'}
  let notify, view = {status: 'ready', current: primary, routable: true}
  readProjection = () => ({next: view.current})
  globalThis.localStorage = {getItem: () => '1'}
  t.after(() => { delete globalThis.localStorage; delete ctx.remote.dictation })
  t.mock.method(globalThis, 'fetch', async () => new Response('ticket'))
  t.mock.method(ctx.modelDirectories, 'directoryFor', () => ({store: {
    subscribe: callback => { notify = callback; return () => {} }, getSnapshot: () => view,
  }}))
  ctx.remote.dictation = {listen: (_, ticket, signal) => ({
    send(frame) {
      sent.push(frame)
      if (sent.length !== 1) return
      const effort = {...primary, reasoningEffort: 'high'}
      for (const update of [
        {status: 'selecting', pending: effort}, {status: 'ready', current: effort, pending: null},
        {status: 'selecting', pending: changed}, {status: 'error', pending: null},
        {status: 'ready', current: changed},
      ]) {
        view = {...view, ...update}
        notify()
        aborted.push(signal.aborted)
      }
    },
    async *[Symbol.asyncIterator]() { yield {type: 'ready', protocol: 6, primary, route, window: 50} },
  })}
  await render().toggle()
  assert.deepEqual(aborted, [false, false, false, false, true])
  assert.equal(sent.length, 1)
  assert.equal(sent[0].model, 'B')
  assert.equal(render().error, 'error.modelChanged')
})

// --- Context capture with per-session conversation views ---

function contextDifference(actual, expected) {
  const limit = Math.min(actual.length, expected.length)
  for (let i = 0; i < limit; i++) if (actual.charCodeAt(i) !== expected.charCodeAt(i)) return i
  return actual.length === expected.length ? -1 : limit
}
function assertContext(actual, expected, label) {
  // Never put context or draft text in assertion messages or logs.
  assert.equal(typeof actual, 'string', label + ': context frame missing')
  assert.equal(actual.length, expected.length, label + ': UTF-16 length')
  assert.equal(contextDifference(actual, expected), -1, label + ': first differing UTF-16 offset')
}
function assertUnchanged(fixture, text, label) {
  assert.equal(fixture.node.data === text, true, label + ': draft text changed')
  assert.equal(fixture.writes.length, 0, label + ': draft was written')
  assert.deepEqual(fixture.sends, {user: 0, blocked: 0, plugin: 0}, label + ': plugin send')
}
function startFrame(stream, label) {
  const frame = stream.frames.find(frame => 'provider' in frame)
  assert.ok(frame, label + ': start frame')
  return frame
}
async function endEmptyRound(view, stream, label) {
  await stopFrom(view)
  await until(() => stream.frames.some(frame => 'stoppingAt' in frame), label + ' stoppingAt')
  await until(() => stream.frames.some(frame => frame.audioEnd === true), label + ' audioEnd')
  await emit(stream, {type: 'done'})
  await until(() => stream.ended, label + ' ended')
  await settle()
}

test('插件设置单独保存听写档位，重开后每轮启动帧带入最新选择',async t=>{
  const state=setupDictation(t,{route:{provider:'p',model:'m'}})
  function page(){
    const hooks=createHooks()
    hooks.begin();activeHooks=hooks
    try{return Settings().props.children.filter(n=>n?.type==='label').map(n=>n.props.children[0].props)}
    finally{activeHooks=null}
  }
  assert.deepEqual(page().map(x=>x.value),['light','medium','heavy'])
  for(const level of ['medium','heavy','light','medium']){
    assert.deepEqual(page().filter(x=>x.checked).map(x=>x.value),[level])
    const fixture=createSessionFixture('tier-'+level,{initial:'',start:0,end:0})
    const view=mountSession(fixture)
    const {stream}=await beginDictation(state,fixture,view)
    const frame=startFrame(stream,level)
    assert.equal(frame.polishTier,level)
    page().find(x=>x.value===({light:'medium',medium:'heavy',heavy:'light'})[level]).onChange()
    assert.equal(frame.polishTier,level)
    await endEmptyRound(view.render(),stream,level)
    assertUnchanged(fixture,'',level);view.unmount();await settle()
  }
  t.mock.method(localStorage,'setItem',()=>{throw Error('read only')})
  page()[0].onChange()
  assert.equal(page()[2].checked,true)
  localStorageData.set(pkg.name+':polishTier','invalid')
  assert.equal(page()[1].checked,true)
  t.mock.method(localStorage,'getItem',()=>{throw Error('unavailable')})
  assert.equal(page()[1].checked,true)
})

test('语境上限：草稿两侧与最近可见问答合计 799、800、801 个 UTF-16 代码单元', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const left = '甲'.repeat(98) + '😀' // 100 UTF-16 code units
  const right = '𠀀' + '乙'.repeat(98) // 100 UTF-16 code units
  const initial = left + right
  const nearby = left + '｜' + right
  assert.equal(left.length, 100)
  assert.equal(right.length, 100)
  assert.equal(nearby.length, 201)
  const answer = '答'.repeat(299)
  for (const userLength of [297, 298, 299]) {
    const total = 799 + (userLength - 297)
    const user = '问'.repeat(userLength)
    const A = createSessionFixture('语境上限' + userLength, {
      initial, start: 100, end: 100, chat: [userNode(user), answerNode(answer)],
    })
    const a = mountSession(A)
    const {stream} = await beginDictation(state, A, a)
    const frame = startFrame(stream, 'total ' + total)
    const expected = (nearby + '\n' + user + '\n' + answer).slice(0, 800)
    assert.equal(total, nearby.length + 1 + user.length + 1 + answer.length)
    assert.equal(expected.length, Math.min(total, 800))
    assertContext(frame.context, expected, 'total=' + total)
    assert.equal(frame.context.length, total === 801 ? 800 : total)
    assertUnchanged(A, initial, 'total ' + total)
    assert.equal(state.holds, 1)
    await endEmptyRound(a.render(), stream, 'total ' + total)
    assert.equal(state.holds, 0)
    a.unmount()
    await settle()
  }
})

test('语境内容过滤：隐藏问答不进入发出帧，未定稿助手与选区原文也不进入', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const initial = '甲乙丙丁'
  const A = createSessionFixture('隐藏过滤', {
    initial, start: 1, end: 2,
    chat: [
      userNode('可见问旧'),
      answerNode('可见答旧'),
      answerNode('未定稿答', 'visible', 'streaming'),
      userNode('隐藏问新', 'hidden'),
      answerNode('隐藏答新', 'hidden'),
    ],
  })
  const a = mountSession(A)
  const {stream} = await beginDictation(state, A, a)
  const frame = startFrame(stream, 'hidden-filter')
  // Selection 乙 is replaced by the separator; text on both sides stays.
  assertContext(frame.context, ('甲｜丙丁' + '\n' + '可见问旧' + '\n' + '可见答旧').slice(0, 800), 'hidden-filter')
  for (const excluded of ['隐藏问新', '隐藏答新', '未定稿答', '乙'])
    assert.equal(frame.context.includes(excluded), false, 'hidden or unstaged content leaked')
  for (const included of ['可见问旧', '可见答旧'])
    assert.equal(frame.context.includes(included), true, 'visible conversation missing')
  assertUnchanged(A, initial, 'hidden-filter')
  assert.equal(state.holds, 1)
  await endEmptyRound(a.render(), stream, 'hidden-filter')
  assert.equal(state.holds, 0)
  a.unmount()
  await settle()
})

test('语境跨会话隔离：其他会话的可见问答和草稿不进入发出帧', async t => {
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const A = createSessionFixture('会话甲', {
    initial: '甲稿正文', start: 1, end: 1,
    chat: [userNode('甲会话问'), answerNode('甲会话答')],
  })
  const B = createSessionFixture('会话乙', {
    initial: '乙稿正文', start: 1, end: 1,
    chat: [userNode('乙会话问'), answerNode('乙会话答')],
  })
  const a = mountSession(A)
  const b = mountSession(B)

  const first = await beginDictation(state, A, a)
  const frameA = startFrame(first.stream, 'A')
  assertContext(frameA.context, ('甲｜稿正文' + '\n' + '甲会话问' + '\n' + '甲会话答').slice(0, 800), 'A')
  for (const leaked of ['乙会话问', '乙会话答', '乙稿正文'])
    assert.equal(frameA.context.includes(leaked), false, 'A leaked another session')
  assertUnchanged(A, '甲稿正文', 'A start')
  assert.equal(B.node.data === '乙稿正文', true, 'B draft changed')
  assert.equal(B.writes.length, 0)

  B.activate()
  assert.equal(b.render().props.background, true)
  await endEmptyRound(b.render(), first.stream, 'A from B')
  assert.equal(state.holds, 0)
  assertUnchanged(A, '甲稿正文', 'A after stop')
  assert.equal(B.node.data === '乙稿正文', true, 'B draft changed')
  assert.equal(B.writes.length, 0)

  const second = await beginDictation(state, B, b)
  const frameB = startFrame(second.stream, 'B')
  assertContext(frameB.context, ('乙｜稿正文' + '\n' + '乙会话问' + '\n' + '乙会话答').slice(0, 800), 'B')
  for (const leaked of ['甲会话问', '甲会话答', '甲稿正文'])
    assert.equal(frameB.context.includes(leaked), false, 'B leaked another session')
  assert.equal(A.node.data === '甲稿正文', true, 'A draft changed')
  assert.equal(A.writes.length, 0)
  assertUnchanged(B, '乙稿正文', 'B start')
  assert.equal(state.holds, 1)
  await endEmptyRound(b.render(), second.stream, 'B')
  assert.equal(state.holds, 0)
  assertUnchanged(A, '甲稿正文', 'A after B')
  assertUnchanged(B, '乙稿正文', 'B after stop')
  a.unmount()
  b.unmount()
  await settle()
})

// --- Property test: reproducible random context samples ---

const PROPERTY_VARIANTS = ['pair', 'answerOnly', 'userAfterAnswer', 'userOnly', 'unsettledOnly', 'hiddenOnly', 'empty']
const PROPERTY_SAMPLES = 42
function propertySeed() {
  const raw = process.env.TEST_SEED
  if (raw === undefined) return 0x5eed1234
  assert.match(raw, /^(0|[1-9][0-9]*)$/, 'TEST_SEED must be a decimal uint32')
  const seed = Number(raw)
  assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'TEST_SEED must be a decimal uint32')
  return seed
}
function propertyRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
function randomInt(rng, max) { return Math.floor(rng() * max) }
function randomUnits(rng, length) {
  const alphabet = ['a', 'b', '中', '文', '演', '😀', '𠀀', '🚀']
  let text = ''
  while (text.length < length) {
    let unit = alphabet[randomInt(rng, alphabet.length)]
    if (text.length + unit.length > length) unit = 'z'
    text += unit
  }
  return text
}
function mixedBlocks(rng, text, content) {
  const pieces = []
  if (text.length > 3 && rng() < 0.5) {
    let cut = 1 + randomInt(rng, text.length - 1)
    const code = text.charCodeAt(cut)
    if (code >= 0xdc00 && code <= 0xdfff) cut = Math.min(text.length - 1, cut + 1)
    if (cut > 0 && cut < text.length) pieces.push(text.slice(0, cut), text.slice(cut))
    else pieces.push(text)
  } else pieces.push(text)
  const blocks = pieces.map(piece => content ? {type: 'text', text: piece} : {kind: 'text', text: piece})
  if (rng() < 0.4) blocks.splice(randomInt(rng, blocks.length + 1), 0,
    content ? {type: 'image', text: '非文字块不进入语境'} : {kind: 'tool', text: '非文字块不进入语境'})
  return blocks
}
function olderPair(rng) {
  return [
    {kind: 'user', data: {content: mixedBlocks(rng, '旧问' + randomUnits(rng, 1 + randomInt(rng, 40)), true)}},
    {kind: 'assistant-step', data: {status: 'settled', blocks: mixedBlocks(rng, '旧答' + randomUnits(rng, 1 + randomInt(rng, 40)), false)}},
  ]
}
function hiddenNode(rng, kind) {
  const text = (kind === 'user' ? '隐问' : '隐答') + randomUnits(rng, 1 + randomInt(rng, 80))
  return kind === 'user'
    ? {kind: 'user', visibility: 'hidden', data: {content: mixedBlocks(rng, text, true)}}
    : {kind: 'assistant-step', visibility: 'hidden', data: {status: 'settled', blocks: mixedBlocks(rng, text, false)}}
}
function propertySample(rng, index) {
  const variant = PROPERTY_VARIANTS[index % PROPERTY_VARIANTS.length]
  const round = Math.floor(index / PROPERTY_VARIANTS.length)
  const boundary = variant === 'pair' && round % 2 === 0
  let user = '', answer = ''
  let left, selected, right
  if (boundary) {
    left = randomUnits(rng, 100)
    selected = round % 4 === 0 ? '' : randomUnits(rng, round)
    right = randomUnits(rng, 100)
    user = randomUnits(rng, 297 + ((round / 2) % 3))
    answer = randomUnits(rng, 299)
  } else {
    left = randomUnits(rng, randomInt(rng, 131))
    selected = randomUnits(rng, randomInt(rng, 9))
    right = randomUnits(rng, randomInt(rng, 131))
    if (variant !== 'hiddenOnly' && variant !== 'empty') {
      user = randomUnits(rng, 1 + randomInt(rng, 320))
      answer = randomUnits(rng, 1 + randomInt(rng, 320))
    }
  }
  const initial = left + selected + right
  const nearby = left.slice(-100) + '｜' + right.slice(0, 100)
  const visibleUser = text => ({kind: 'user', data: {content: mixedBlocks(rng, text, true)}})
  const visibleAnswer = (text, status = 'settled') => ({kind: 'assistant-step', data: {status, blocks: mixedBlocks(rng, text, false)}})
  const layouts = {
    pair: {nodes: () => [...olderPair(rng), visibleUser(user), visibleAnswer(answer)], recent: user.slice(-299) + '\n' + answer.slice(-300)},
    answerOnly: {nodes: () => [visibleAnswer(answer)], recent: answer.slice(-300)},
    userAfterAnswer: {nodes: () => [visibleAnswer(answer), visibleUser(user)], recent: user.slice(-299) + '\n'},
    userOnly: {nodes: () => [...olderPair(rng), visibleUser(user)], recent: user.slice(-299) + '\n'},
    unsettledOnly: {nodes: () => [...olderPair(rng), visibleUser(user), visibleAnswer(answer, 'streaming')], recent: user.slice(-299) + '\n'},
    hiddenOnly: {nodes: () => [], recent: ''},
    empty: {nodes: () => [], recent: ''},
  }
  const nodes = layouts[variant].nodes()
  if (variant !== 'empty' && (variant === 'hiddenOnly' || rng() < 0.8)) {
    if (variant === 'hiddenOnly' || rng() < 0.75) nodes.push(hiddenNode(rng, 'user'))
    if (variant === 'hiddenOnly' || rng() < 0.75) nodes.push(hiddenNode(rng, 'answer'))
  }
  const chat = variant === 'empty' ? (index % 2 === 0 ? null : []) : nodes
  const recent = layouts[variant].recent
  const expectedContext = (nearby + '\n' + recent).slice(0, 800)
  if (boundary) {
    const total = nearby.length + 1 + recent.length
    assert.equal(nearby.length, 201, 'boundary nearby length')
    assert.equal(total, 799 + ((round / 2) % 3), 'boundary combined length')
    assert.equal(expectedContext.length, Math.min(total, 800), 'boundary expected length')
  }
  return {variant, initial, start: left.length, end: left.length + selected.length, expectedContext, chat}
}

test('Property 语境截取：随机样本下只保留原会话可见内容且至多 800 个 UTF-16 单元', async t => {
  const seed = propertySeed()
  const rng = propertyRandom(seed)
  const state = setupDictation(t, {route: {provider: 'p', model: 'm'}})
  const other = createSessionFixture('P-other', {initial: '别稿', chat: [userNode('别问'), answerNode('别答')]})
  const o = mountSession(other)
  for (let index = 0; index < PROPERTY_SAMPLES; index++) {
    const sample = propertySample(rng, index)
    const label = `seed=${seed} sample=${index} variant=${sample.variant}`
    const fixture = createSessionFixture(`P${index}A`, {
      initial: sample.initial, start: sample.start, end: sample.end, chat: sample.chat,
    })
    const a = mountSession(fixture)
    try {
      const {stream} = await beginDictation(state, fixture, a)
      const frame = startFrame(stream, label)
      assertContext(frame.context, sample.expectedContext, label)
      assert.equal(frame.context.includes('别问'), false, label + ': other session question leaked')
      assert.equal(frame.context.includes('别答'), false, label + ': other session answer leaked')
      assert.equal(frame.context.includes('别稿'), false, label + ': other session draft leaked')
      assertUnchanged(fixture, sample.initial, label + ': capture')
      assert.equal(state.holds, 1, label + ': only startup session retained')
      await endEmptyRound(a.render(), stream, label)
      assert.equal(state.holds, 0, label + ': retain released')
    } catch (error) {
      if (error && typeof error.message === 'string' && !error.message.startsWith(label))
        error.message = label + ': ' + error.message
      throw error
    } finally {
      a.unmount()
      await settle()
    }
  }
  assertUnchanged(other, '别稿', 'other session')
  o.unmount()
  await settle()
})
