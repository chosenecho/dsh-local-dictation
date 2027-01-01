"""Isolated Windows DSH Web draft replay. No model, recording or real media input."""
import argparse, ctypes, json, os, queue, re, shutil, socket, subprocess, sys, tempfile, threading, time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
PLUGIN = 'dsh-voice-input-together'
VERSION = '0.4.0-rc.2'
BASE = '2660a5e860cbeb903d6eeb2efe9ce3580e2a9f87'
MARK = 'return module.exports}})'
HOOK = r"""return (p=>({...p,inject:[...p.inject,'workspaces','uiWorkspace','sessions','conversation'],async apply(ctx){
 const s = window.testSessions = {
  create:async path=>ctx.sessions.create({workspaceId:(await ctx.workspaces.create({path})).workspaceId}),
  show:id=>ctx.uiWorkspace.openSession(id),
  holds:id=>ctx.sessions.retainInfo(id).getSnapshot().retainedBy['dsh-voice-input-together']??0,
  views:new Map(),
  observe(id,chat){
   s.current=id
   if(typeof chat?.nodes?.values!=='function'){
    s.views.delete(id)
    return
   }
   s.views.set(id,chat.nodes)
   if(Array.from(chat.nodes.values()).some(n=>n.kind==='user'))s.invalid=true
  },
  seed(text){
   const input=ctx.conversation.input.for(ctx.sessions.binding(s.current).ctx)
   input.setDraft(text)
   return input.state.getSnapshot().draft===text
  },
  change(id,kind){
   const input=ctx.conversation.input.for(ctx.sessions.binding(id).ctx)
   const before=input.state.getSnapshot()
   if(kind==='attachment'){
    const key='fixture-attachment'
    if(!input.addAttachments([key]))return false
    const added=input.state.getSnapshot()
    if(!input.removeAttachment(key))return false
    const after=input.state.getSnapshot()
    return before.attachmentIds.length===0 && added.attachmentIds.length===1 && added.attachmentIds[0]===key &&
     after.attachmentIds.length===0 && after.attachmentIds!==before.attachmentIds &&
     before.draftRev===added.draftRev && added.draftRev===after.draftRev &&
     added.draft===before.draft && after.draft===before.draft
   }
   input.setDraft('手改')
   if(kind==='same')input.setDraft('左新右')
   const after=input.state.getSnapshot()
   return after.draftRev>before.draftRev && after.draft===(kind==='same'?before.draft:'手改')
  }
 }
 await p.apply(ctx)
 Object.defineProperty(ctx.get('remote:dictation'),'listen',{configurable:true,value(id,ticket,signal){
  const events=[], r=s.round={id,ticket,signal,rev:0}
  let wake
  function push(e){events.push(e);wake?.()}
  r.partial=(rev,text,segment=1)=>push({type:'partial',segment,rev,text})
  return {
   send(f){
    if(f.seq)push({type:'ack',seq:f.seq})
    if(f.audioEnd)r.drained=true
    if(f.stoppingAt)r.stop=performance.now()
    if(f.provider||f.model||f.context)s.invalid=true
   },
   dispose(){events.length=0;r.partial(99,'迟到')},
   async *[Symbol.asyncIterator](){
    try{
     yield {type:'ready',protocol:6,window:50}
     while(true){
      if(!events.length)await new Promise(resolve=>wake=resolve)
      const e=events.shift()
      if(e.rev===99)r.late=signal.aborted
      yield e
      if(e.type==='partial')r.rev=e.rev // consumer has asked for the next event
     }
    }finally{r.closed=performance.now()}
   }
  }
 }})
 s.ready=true
}}))(module.exports)}})"""

MEDIA = r"""Object.defineProperty(navigator,'mediaDevices',{value:Object.assign(new EventTarget(),{
 enumerateDevices:async()=>[],
 async getUserMedia(){
  const r=testSessions.round, audio=new AudioContext({sinkId:{type:'none'}})
  r.source=audio.createMediaStreamDestination()
  r.track=r.source.stream.getAudioTracks()[0]
  r.signal.addEventListener('abort',()=>audio.close(),{once:true})
  return r.source.stream
 }
})})"""

# Restrict Node and its workers as well as the browser. Local IPC may use named pipes.
LOCAL = r"""const net=require('node:net'),connect=net.Socket.prototype.connect
net.Socket.prototype.connect=function(...args){
 const a=Array.isArray(args[0])?args[0][0]:args[0]
 const pipe=typeof a==='string'?a:a?.path
 if(!pipe?.startsWith('\\\\.\\pipe\\') && (a?.host??args[1])!=='127.0.0.1')
  throw Error('non-loopback connection')
 return connect.apply(this,args)
}"""

def prepare(lab, original):
    (lab/'work').mkdir()
    profile = lab/'.dsh/profiles/web'
    plugin = profile/'node_modules'/PLUGIN
    plugin.mkdir(parents=True)
    for name in ('package.json', 'cordis.patch.yml', 'index.mjs', 'icon.svg'):
        shutil.copyfile(ROOT/name, plugin/name)
    shutil.copytree(ROOT/'locale', plugin/'locale')
    data = (subprocess.check_output(['git', 'show', BASE + ':client.js'], cwd=ROOT, stderr=subprocess.DEVNULL)
            if original else (ROOT/'client.js').read_bytes()).decode('utf8')
    # Keep the actual guard intact. Mark the arrival and fall-through in the
    # disposable bundle, so a producer-only late event cannot pass the test.
    guard = r'(for await\(let ([\w$]+) of [\w$]+\)\{)(if\(([\w$]+)\.aborted\)return;)(?=if\(\2\.type==="ready"\))'
    data, guard_count = re.subn(guard, r'\1if(\2.rev===99)testSessions.round.atGuard=\4.aborted;\3if(\2.rev===99)testSessions.round.fellThrough=true;', data)
    if guard_count != 1:
        raise ValueError('stream cancellation guard')
    # Observe the mounted session and chat nodes without touching input actions.
    button = r'(sessionId:([\w$]+),inputActions:[\w$]+,locked:[\w$]+,onActiveChange:[\w$]+,useInput:[\w$]+,useConversation:([\w$]+)\}\)\{)'
    data, n = re.subn(button, r'\1window.testSessions.observe(\2,\3?.(v=>v.views.get("chat")));', data)
    if n != 1 or data.count(MARK) != 1:
        raise ValueError('bundle')
    (plugin/'client.js').write_text(data.replace(MARK, HOOK), 'utf8')
    pkg = dict(name='draft-lab', private=True, dependencies={PLUGIN: json.loads((plugin/'package.json').read_bytes())['version']},
               dsh=dict(profile=dict(bundles=['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', PLUGIN])))
    patch = [dict(id='ui-settings-general', config=dict(welcomeNoticeVersion='2026-09-28.1')),
             dict(id='working-directory', config=dict(defaultDirectory=str(lab/'work')))]
    for name, value in [('package.json', pkg), ('cordis.yml', []), ('cordis.patch.yml', patch)]:
        (profile/name).write_text(json.dumps(value), 'utf8')
    (lab/'local.cjs').write_text(LOCAL, 'utf8')

def replay(page, origin, url, original, timeout):
    from playwright.sync_api import expect
    tickets, errors, a = [], [], None

    def route(r):
        req = r.request
        u = urlsplit(req.url)
        if not req.url.startswith(origin+'/'):
            return r.continue_() if req.url.startswith('blob:'+origin+'/') else r.abort()
        if u.path.endswith('/prompt'):
            errors.append('unexpected send')
            return r.abort()
        if u.path != '/dictation/local':
            return r.continue_()
        if (req.method != 'POST' or req.headers.get('x-dictation-model') != 'check'
                or parse_qs(u.query).get('sessionId') != [a]):
            errors.append('unexpected request')
            return r.abort()
        tickets.append(str(uuid4()))
        r.fulfill(status=200, body=tickets[-1])

    page.set_default_timeout(20000)
    page.on('pageerror', lambda _: errors.append('page'))
    page.context.route('**/*', route)
    page.context.route_web_socket('**/*', lambda ws: ws.connect_to_server()
                                  if ws.url.startswith('ws'+origin[4:]+'/') else ws.close())
    page.add_init_script(MEDIA)
    page.goto(url)
    wait, js = page.wait_for_function, page.evaluate
    wait('()=>window.testSessions?.ready', timeout=40000)
    intro = page.get_by_role('dialog', name=re.compile('^(开始使用|Get started)$'))
    page.add_locator_handler(intro, lambda: page.keyboard.press('Escape'))
    a, b = [js('p=>testSessions.create(p)', str(Path.cwd()/'work')) for _ in range(2)]
    assert a and b and a != b
    ed = page.locator('[data-composer-card] [contenteditable=true]:visible').last
    btn = page.locator('#dictation')

    def show(sid):
        js('id=>testSessions.show(id)', sid)
        wait('id=>testSessions.current===id', arg=sid)
        ed.wait_for()

    def seed(text):
        # Reset through the host so a remounted editor cannot lose a Backspace.
        if ed.inner_text().strip():
            assert js('()=>testSessions.seed("")')
            expect(ed).to_have_text('')
        assert js('text=>testSessions.seed(text)', text)
        expect(ed).to_have_text(text)
        ed.click()
        expect(ed).to_be_focused()

    show(b)
    seed('另一稿')
    show(a)
    expect(ed).to_have_text('')
    cases = ['foreground', 'background', 'edit', 'same', 'attachment', 'remaining']
    cases += ['timeout-front', 'timeout-back'] if timeout else []
    for i, case in enumerate(cases, 1):
        print('case', case, flush=True)
        background = case not in ('foreground', 'timeout-front')
        seed('左旧右')
        for key in ('Home', 'ArrowRight', 'Shift+ArrowRight'):
            ed.press(key)
        wait("()=>getSelection().toString()==='旧'")
        btn.click()
        expect(btn).to_have_attribute('data-state', 'listening')
        assert len(tickets) == i and js('([id,t])=>testSessions.round.id===id && testSessions.round.ticket===t', [a, tickets[-1]])
        assert js('id=>testSessions.holds(id)===1', a)
        js("()=>testSessions.round.partial(1,'新')")
        expect(ed).to_have_text('左新右')
        if background:
            show(b)
            page.locator('.ds-voice[data-background]').wait_for()
            expect(ed).to_have_text('另一稿')
            ed.focus()
        if case == 'remaining':
            js("()=>testSessions.round.partial(2,'余',2)")
        js("()=>testSessions.round.partial(3,'')")
        wait('()=>testSessions.round.rev===3')
        if not background:
            expect(ed).to_have_text('左右')
        assert js("()=>testSessions.round.track.readyState==='live'")
        if case.startswith('timeout'):
            btn.click()
            expect(btn).to_have_attribute('data-state', 'draining')
            wait('()=>testSessions.round.drained')
        else:
            js("()=>testSessions.round.track.dispatchEvent(new Event('ended'))")
        wait('()=>testSessions.round.closed')
        expect(btn).to_have_attribute('data-state', 'idle')
        assert js("()=>{const r=testSessions.round;return r.late && r.atGuard && !r.fellThrough && r.track.readyState==='ended'}")
        if case.startswith('timeout'):
            assert js('()=>testSessions.round.closed-testSessions.round.stop>=14900')
        expected = '左右' if original else '左旧右'
        if background:
            assert js('id=>testSessions.holds(id)===1', a)
            if case in ('edit', 'same', 'attachment'):
                assert js('args=>testSessions.change(...args)', [a, case])
                expected = '手改' if case == 'edit' else '左新右'
            elif case == 'remaining':
                expected = '左余右'
            expect(ed).to_be_focused()
            assert ed.inner_text() == '另一稿'
            show(a)
        wait('id=>testSessions.holds(id)===0', arg=a)
        expect(ed).to_have_text(expected)
        assert ed.inner_text() == expected and not errors
        if not background and not original:
            wait("()=>getSelection().toString()==='旧'", timeout=3000)
    show(b)
    expect(ed).to_have_text('另一稿')
    assert js("""ids=>ids.every(id=>testSessions.views.has(id) &&
        !Array.from(testSessions.views.get(id).values()).some(node=>node.kind==='user'))""", [a,b])
    assert len(tickets) == len(cases) and not errors and js('()=>!testSessions.invalid')

def run(args):
    from contextlib import closing
    from playwright.sync_api import sync_playwright
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = str(sock.getsockname()[1])
    origin = 'http://127.0.0.1:'+port
    cli = Path(os.environ['DSH_MODULES'])/'@deepseek-ai/dsh/lib/bin.js'
    command = ['node', cli, '--profile', 'web', '--host', '127.0.0.1', '--port', port, '--no-open']
    env = dict(os.environ, NODE_OPTIONS='--require="'+(Path.cwd()/'local.cjs').as_posix()+'"')
    host = subprocess.Popen(command, cwd='work', env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            stdin=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
    urls = queue.Queue()
    def drain():
        for line in host.stdout:
            _, marker, url = line.decode('utf8', 'replace').partition('dsh web: ')
            if marker and url.strip().startswith(origin+'/'):
                urls.put(url.strip())
        urls.put(None)

    try:
        threading.Thread(target=drain, daemon=True).start()
        url = urls.get(timeout=75)
        assert url and host.poll() is None
        with sync_playwright() as pw:
            browser = pw.chromium.launch(args=['--disable-background-networking', '--use-fake-device-for-media-stream',
                '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--proxy-server=http://127.0.0.1:1'])
            with closing(browser):
                replay(browser.new_page(locale='zh', service_workers='block'), origin, url, args.original, args.timeout)
    finally:
        host.kill()
        host.wait(timeout=10)

def supervise(args):
    import _winapi
    modules = Path(os.environ['DSH_MODULES']).resolve(strict=True)
    if not os.environ['DICTATION_LAB_DIR'].strip() or not os.environ['DSH_MODULES'].strip():
        raise ValueError('isolation')
    if json.loads((modules/'@deepseek-ai/dsh/package.json').read_bytes())['version'] != VERSION:
        raise ValueError('version')
    with tempfile.TemporaryDirectory(prefix='draft-', dir=os.environ['DICTATION_LAB_DIR']) as tmp:
        lab = Path(tmp).resolve()
        prepare(lab, args.original)
        _winapi.CreateJunction(str(modules), str(lab/'node_modules'))
        env = {k:v for k,v in os.environ.items() if k.upper() in ('PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC',
               'PATHEXT', 'PROGRAMFILES', 'SYSTEMDRIVE', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS')}
        env.update(HOME=tmp, USERPROFILE=tmp, TMP=tmp, TEMP=tmp, APPDATA=str(lab/'appdata'), LOCALAPPDATA=str(lab/'local'),
                   DSH_HOME=str(lab/'.dsh'), DSH_DICTATION_MODELS=str(lab/'empty'), DSH_MODULES=str(modules),
                   PLAYWRIGHT_BROWSERS_PATH=os.getenv('PLAYWRIGHT_BROWSERS_PATH') or str(Path(os.environ['LOCALAPPDATA'])/'ms-playwright'),
                   NO_PROXY='127.0.0.1', HTTP_PROXY='http://127.0.0.1:1', HTTPS_PROXY='http://127.0.0.1:1')
        # The actual Python worker joins before spawning anything, even under a venv launcher.
        name = 'draft-'+uuid4().hex
        job = ctypes.c_void_p(kernel.CreateJobObjectW(None, name))
        limits = (ctypes.c_uint32 * 36)()  # JOBOBJECT_EXTENDED_LIMIT_INFORMATION, x64
        limits[4] = 0x2000
        try:
            if not job or not kernel.SetInformationJobObject(job, 9, limits, ctypes.sizeof(limits)):
                raise ctypes.WinError(ctypes.get_last_error())
            cmd = [sys.executable, '-X', 'utf8', '-B', Path(__file__).resolve(), '--job', name, *sys.argv[1:]]
            subprocess.run(cmd, cwd=lab, env=env, timeout=240, check=True, stderr=subprocess.DEVNULL)
        finally:
            try:
                if job:
                    kernel.TerminateJobObject(job, 1)
                    # JOBOBJECT_BASIC_ACCOUNTING_INFORMATION.ActiveProcesses
                    counts = (ctypes.c_uint32 * 12)()
                    deadline = time.monotonic() + 10
                    while True:
                        if not kernel.QueryInformationJobObject(job, 1, counts, ctypes.sizeof(counts), None):
                            raise ctypes.WinError(ctypes.get_last_error())
                        if not counts[10]:
                            break
                        if time.monotonic() >= deadline:
                            raise RuntimeError('job still active')
                        time.sleep(0.05)
            finally:
                if job:
                    kernel.CloseHandle(job)
                (lab/'node_modules').rmdir()

if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Assertions must be enabled')
    parser = argparse.ArgumentParser()
    parser.add_argument('--original', action='store_true')
    parser.add_argument('--timeout', action='store_true')
    parser.add_argument('--job', help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.CreateJobObjectW.restype = kernel.OpenJobObjectW.restype = ctypes.c_void_p
        if args.job:
            handle = ctypes.c_void_p(kernel.OpenJobObjectW(1, False, args.job))
            if not handle or not kernel.AssignProcessToJobObject(handle, ctypes.c_void_p(-1)):
                raise ctypes.WinError(ctypes.get_last_error())
            kernel.CloseHandle(handle)
            run(args)
        else:
            supervise(args)
            count = 8 if args.timeout else 6
            print(f'REPRODUCED losses={count-4} controls=4' if args.original else f'PASS cases={count}')
    except Exception as exc:
        import traceback
        line = [f.lineno for f in traceback.extract_tb(exc.__traceback__) if f.filename == __file__]
        print('FAIL', type(exc).__name__, line[-1:] or '?', flush=True)
        sys.exit(1)
