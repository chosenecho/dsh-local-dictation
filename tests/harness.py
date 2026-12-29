"""Run a disposable DSH Web profile with actual X-ASR and a scripted local LLM."""
from pathlib import Path
import json, os, shutil, socket, subprocess, sys, tempfile, threading, time
from urllib.parse import quote
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
language='en' if '--en' in sys.argv else 'zh'
languages=[lang for lang in ('zh','en','ja','es','fr','de','ru','pt') if lang!=language]+[language]
def messages(lang):
 return json.loads((root/'client/locales'/f'{lang}.json').read_bytes())
ui=messages(language)
modules=Path(os.environ['DSH_MODULES']).resolve()
lab=Path(tempfile.mkdtemp(prefix='voice-ui-',dir=os.environ.get('DICTATION_LAB_DIR',modules.parent)))
print('evidence',lab,flush=True)
work=lab/'work'
work.mkdir()
profile=lab/'.dsh/profiles/web'
plugin=profile/'node_modules/dsh-voice-input-together'
plugin.mkdir(parents=True)
subprocess.run(['node','build.mjs'],cwd=root,check=True,env={**os.environ,'DICTATION_BUILD_DIR':str(plugin)})
for f in ['package.json','cordis.patch.yml']:
 shutil.copy(root/f,plugin/f)
shutil.copytree(root/'locale',plugin/'locale')
shutil.copytree(root/'host',plugin/'host')
for dep in ['@ozymandiasthegreat','sherpa-onnx-node','sherpa-onnx-win-x64']:
 shutil.copytree(root/'node_modules'/dep,plugin/'node_modules'/dep)
# Test-only workspace and locale controls, no changes to the installed profile.
client=plugin/'client.js'
bundle=client.read_text('utf8')
assert bundle.count('return module.exports}})')==1
client.write_text(bundle.replace('return module.exports}})',"""return (p=>({...p,inject:[...p.inject,'workspaces','configForms','uiWorkspace','sessions','conversation','modelDirectories'],async apply(ctx){
 window.testSessions={
  create:async path=>ctx.sessions.create({workspaceId:(await ctx.workspaces.create({path})).workspaceId}),
  show:id=>ctx.uiWorkspace.openSession(id),
  holds:id=>ctx.sessions.retainInfo(id).getSnapshot().retainedBy['dsh-voice-input-together']??0,
  cycleAttachment:id=>{
   const input=ctx.conversation.input.for(ctx.sessions.binding(id).ctx)
   input.addAttachments(['fixture-attachment'])
   input.removeAttachment('fixture-attachment')
  },
  change:id=>ctx.conversation.input.for(ctx.sessions.binding(id).ctx).setDraft('changed'),
  changeModel:async(id,model='b-only')=>(await ctx.modelDirectories.directoryFor(id).select({provider:'conversation',model})).ok,
  selected:id=>ctx.modelDirectories.directoryFor(id).store.getSnapshot().current?.model
 }
 window.savedLanguage=()=>ctx.configForms.get('locale').getSnapshot().value?.preference
 window.switchLanguage=lang=>ctx.locale.setLocale(lang)
 window.shortcutLabel=()=>ctx.shortcuts.catalog.getSnapshot().find(c=>c.id==='dictation.toggle')?.label
 window.addTestWorkspace=path=>ctx.workspaces.create({path});
 await p.apply(ctx);
 const service=ctx.get('remote:dictation');
 const listen=service.listen;
 Object.defineProperty(service,'listen',{configurable:true,enumerable:true,value:function(...args){
  const sessionId=args[0];
  const handle=listen.apply(service,args);
  window.__dictationCommits??=[];
  return new Proxy(handle,{
   get(target,prop){
    if(prop===Symbol.asyncIterator)return ()=>{
     const iterator=target[Symbol.asyncIterator]();
     return {
      next:async()=>{
       const result=await iterator.next();
       if(!result.done&&result.value&&result.value.type==='commit')
        window.__dictationCommits.push({sessionId,reason:result.value.reason,text:result.value.text});
       return result;
      },
      return:(...more)=>iterator.return?.(...more),
     };
    }
    const value=Reflect.get(target,prop,target);
    return typeof value==='function'?value.bind(target):value;
   },
  });
 }});
 return undefined
}}))(module.exports)}})"""),'utf8')
subprocess.run(['node','--check',client],check=True)
requests=[]
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_POST(self):
  body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  requests.append(body)
  n=len(requests)
  time.sleep(3.4 if n==1 or (n==2 and '--background' in sys.argv) else .45)
  try:
   self.send_response(200)
   self.send_header('Content-Type','text/event-stream')
   self.end_headers()
   for delta,reason in [({'role':'assistant','content':'整理成功。'},None),({},'length' if n==3 and '--background' not in sys.argv else 'stop')]:
    chunk=dict(id='test',object='chat.completion.chunk',created=1,model='lab-only',choices=[dict(index=0,delta=delta,finish_reason=reason)])
    self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
   self.wfile.write(b'data: [DONE]\n\n')
  except ConnectionError:pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
models=[dict(id='lab-only',name='Lab',contextWindow=65536+131072,maxTokens=131072)]
route=dict(displayName='Lab',apiKeyEnv='TEST_KEY',api='openai-completions',baseURL=f'http://127.0.0.1:{server.server_port}/v1',models=models)
patch=[dict(id='ui-settings-general',config=dict(welcomeNoticeVersion='2026-09-28.1')),dict(id='working-directory',config=dict(defaultDirectory=str(work)))]
if '--local' not in sys.argv:
 chat_models=[{**route['models'][0],'id':'chat-only'}]
 if '--background' in sys.argv:chat_models.append({**route['models'][0],'id':'b-only','name':'Other'})
 chat={**route,'models':chat_models}
 patch.extend([dict(id='llm-pi-ai',config=dict(providers={'lab':route,'conversation':chat})),dict(id='agent-default-model',config=dict(provider='conversation',model='chat-only')),dict(id='auxiliary-model',config=dict(model=dict(provider='lab',model='lab-only')))])
pkg={'name':'voice-lab','private':True,'dependencies':{'dsh-voice-input-together':json.loads((plugin/'package.json').read_bytes())['version']},'dsh':{'profile':{'bundles':['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','dsh-voice-input-together']}}}
for name,data in [('package.json',pkg),('cordis.yml',[]),('cordis.patch.yml',patch)]:
 (profile/name).write_text(json.dumps(data),'utf8')
env={k:v for k,v in os.environ.items() if k.upper() in ('PATH','SYSTEMROOT','TEMP','TMP','COMSPEC','PATHEXT','WINDIR','PROGRAMFILES','PROCESSOR_ARCHITECTURE','SYSTEMDRIVE','NUMBER_OF_PROCESSORS')}
env.update(DSH_DICTATION_MODELS=str(root/'models/X-ASR-zh-en/160ms'),HOME=str(lab),USERPROFILE=str(lab),DSH_HOME=str(lab/'.dsh'),APPDATA=str(lab/'appdata'),LOCALAPPDATA=str(lab/'local'),NO_PROXY='127.0.0.1,localhost',HTTPS_PROXY='http://127.0.0.1:1',HTTP_PROXY='http://127.0.0.1:1',TEST_KEY='unused-test')
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0))
 port=str(sock.getsockname()[1])
url='http://127.0.0.1:'+port
log=lab/'web.log'
proc=subprocess.Popen(['node',modules/'@deepseek-ai/dsh/lib/bin.js','--profile','web','--host','127.0.0.1','--port',port,'--no-open'],cwd=work,env=env,stdout=log.open('wb'),stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
try:
 for _ in range(400):
  if proc.poll()!=None:raise RuntimeError('DSH failed')
  if 'dsh web:' in log.read_text(errors='replace'):break
  time.sleep(.15)
 with sync_playwright() as pw:
  media=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+str(root/'research/fixtures/dictation-zh-canonical.wav')]
  native='--minimize' in sys.argv and '--background' in sys.argv
  if native:
   # Playwright's default focus emulation masks document.hidden. Use a disposable
   # native window off screen, with normal timer throttling and no focus emulation.
   data=lab/'chromium'
   chrome=subprocess.Popen([pw.chromium.executable_path,*media,'--no-first-run','--no-default-browser-check',
    '--disable-background-networking','--disable-features=CalculateNativeWinOcclusion','--window-position=-8000,-6000',
    '--remote-debugging-port=0','--user-data-dir='+str(data),'about:blank'],env=env,cwd=lab,
    stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
   for _ in range(150):
    if (data/'DevToolsActivePort').exists():break
    time.sleep(.1)
   debug_port=(data/'DevToolsActivePort').read_text().splitlines()[0]
   b=pw.chromium.connect_over_cdp('http://127.0.0.1:'+debug_port,no_defaults=True)
   page=b.contexts[0].pages[0]
   page.bring_to_front()
   page.set_viewport_size({'width':1200,'height':800})
   cdp=page.context.new_cdp_session(page)
   window=cdp.send('Browser.getWindowForTarget')['windowId']
   def window_state(target):
    cdp.send('Browser.setWindowBounds',dict(windowId=window,bounds=dict(windowState=target)))
    page.wait_for_timeout(500)
    assert cdp.send('Browser.getWindowBounds',dict(windowId=window))['bounds']['windowState']==target
    assert page.evaluate('document.hidden')==(target=='minimized')
  else:
   b=pw.chromium.launch(args=media)
   page=b.new_page(locale=language,color_scheme='dark' if '--dark' in sys.argv else 'light',viewport={'width':1200,'height':800})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)[:150]))
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') or r.request.url.startswith('blob:') else r.abort())
  page.set_default_timeout(25000)
  page.goto(next(x.split('dsh web: ')[1] for x in log.read_text().splitlines() if 'dsh web:' in x))
  page.wait_for_function("()=>window.addTestWorkspace!==undefined",timeout=35000)
  page.wait_for_timeout(2200)
  intro=page.get_by_role('dialog',name='Get started' if language=='en' else '开始使用')
  page.add_locator_handler(intro,lambda:page.keyboard.press('Escape'))
  if intro.count():page.keyboard.press('Escape')
  if '--background' in sys.argv:
   a=page.evaluate('path=>testSessions.create(path)',str(work))
   page.evaluate('sid=>testSessions.show(sid)',a)
  elif not page.locator('#dictation').count():
   if not page.get_by_text('work',exact=True).count():
    page.evaluate('p=>window.addTestWorkspace(p)',str(work))
   page.get_by_text('work',exact=True).first.hover()
   if not page.locator('#dictation').count():
    page.get_by_label('New session in work' if language=='en' else '在“work”中新建会话',exact=True).first.click(timeout=12000)
  page.locator('#dictation').wait_for(timeout=35000)
  page.wait_for_timeout(1200)
  if intro.count():page.keyboard.press('Escape')
  if native:
   page.evaluate('lang=>switchLanguage(lang)',language)
   page.wait_for_timeout(600)
   if intro.count():page.keyboard.press('Escape')
   page.screenshot(path=lab/'native.png')
  ed=page.locator('[contenteditable=true]:visible').last
  btn=page.locator('#dictation')
  card=page.locator('[data-composer-card]').last
  def check_language(lang,action='action.start'):
   copy=messages(lang)
   page.wait_for_function('label=>document.querySelector("#dictation")?.ariaLabel===label',arg=copy[action],timeout=5000)
   assert page.evaluate('shortcutLabel()')==copy['shortcut.toggle'],lang
  def switch(lang,action='action.start'):
   page.evaluate('lang=>switchLanguage(lang)',lang)
   # DSH publishes the local selection before the Host accepts the preference.
   page.wait_for_function('lang=>savedLanguage()===lang',arg=lang,timeout=10000)
   check_language(lang,action)
  def shot(name):
   box=card.bounding_box()
   top=max(0,box['y']-115)
   page.screenshot(path=lab/(name+'.png'),clip=dict(x=box['x']-5,y=top,width=box['width']+10,height=box['height']+box['y']-top+10))
  def state(name):
   page.locator('#dictation[data-state="'+name+'"]').wait_for()
   assert page.locator('.ds-voice').get_attribute('aria-busy')==('true' if name in ('starting','listening','draining','polishing') else 'false')
  def dim():
   return page.evaluate("""()=>[...CSS.highlights].filter(([k])=>k.startsWith('dsh-dictation-')).flatMap(([,v])=>[...v].map(r=>r.toString())).join('')""")
  def seed():
   ed.click()
   ed.evaluate("el=>{el.focus();getSelection().selectAllChildren(el)}")
   page.wait_for_timeout(100)
   page.keyboard.insert_text('前文｜后文')
   page.wait_for_timeout(250)
   assert ed.inner_text()=='前文｜后文'
   ed.evaluate("""el=>{
    const n=document.createTreeWalker(el,NodeFilter.SHOW_TEXT).nextNode()
    getSelection().collapse(n,3)
   }""")
   page.wait_for_timeout(200)
  def start():
   btn.click()
   state('listening')
   page.wait_for_function("()=>[...CSS.highlights.keys()].some(k=>k.startsWith('dsh-dictation-'))")
  if '--background' in sys.argv:
   # Navigate through DSH itself. Test-only hooks never ship in the installed client.
   seed()
   other=[page.evaluate('path=>testSessions.create(path)',str(work)) for _ in range(2)]
   assert len(set([a,*other]))==3
   def show(sid,background=False):
    page.evaluate('sid=>testSessions.show(sid)',sid)
    page.wait_for_timeout(350)
    btn.wait_for()
    if background:
     page.wait_for_function('label=>document.querySelector("#dictation")?.ariaLabel===label',arg=ui['action.background'],timeout=5000)
     assert page.locator('.ds-voice').get_attribute('aria-busy')=='false'
     assert not page.locator('[data-dictation-blocked]').count() and not dim()
   def holds(sid=None):
    return page.evaluate('sid=>testSessions.holds(sid)',a if sid is None else sid)
   def b11_branch(explicit):
    mark=len(requests)
    commit_mark=page.evaluate("()=>(window.__dictationCommits??[]).length")
    if explicit:
     assert page.evaluate('sid=>testSessions.changeModel(sid,"chat-only")',a)
     page.wait_for_function("sid=>testSessions.selected(sid)==='chat-only'",arg=a)
    seed()
    start()
    assert page.evaluate('sid=>testSessions.selected(sid)',a)=='chat-only'
    show(other[0],True)
    ed.click()
    ed.evaluate("el=>{el.focus();getSelection().selectAllChildren(el)}")
    page.keyboard.insert_text('other-draft-marker')
    page.wait_for_timeout(150)
    assert ed.inner_text()=='other-draft-marker'
    assert page.evaluate('sid=>testSessions.changeModel(sid)',other[0])
    page.wait_for_function("sid=>testSessions.selected(sid)==='b-only'",arg=other[0])
    page.wait_for_timeout(3000)
    choices=page.evaluate('ids=>ids.map(sid=>testSessions.selected(sid))',[a,other[0]])
    print('fixture model choices:',choices,flush=True)
    assert choices[1]=='b-only'
    assert choices[0]==('chat-only' if explicit else 'b-only')
    assert page.evaluate("tracks.at(-1).readyState==='live'")
    if explicit:assert holds(a)==1
    btn.click()
    state('idle')
    new_requests=requests[mark:]
    print('B11 request count, expected model, foreign marker present:',len(new_requests),[r.get('model') for r in new_requests],'other-draft-marker' in json.dumps(requests),flush=True)
    if explicit:
     assert len(new_requests)==1 and new_requests[0].get('model')=='lab-only'
    else:
     assert len(new_requests)==0
    assert 'other-draft-marker' not in json.dumps(requests)
    assert ed.inner_text()=='other-draft-marker'
    assert page.evaluate('sid=>testSessions.changeModel(sid,"chat-only")',other[0])
    page.wait_for_function("sid=>testSessions.selected(sid)==='chat-only'",arg=other[0])
    show(a)
    assert holds()==0
    page.wait_for_function("sid=>testSessions.selected(sid)==='chat-only'",arg=a)
    result=ed.inner_text()
    new_commits=page.evaluate("({sid,mark})=>(window.__dictationCommits??[]).slice(mark).filter(c=>c.sessionId===sid)",{'sid':a,'mark':commit_mark})
    assert len(new_commits)==1
    if explicit:
     assert new_commits[0].get('reason')=='polished'
     assert result=='前文｜整理成功。后文'
     print('B11 explicit primary: one lab-only request, no B draft, A filled once OK',flush=True)
    else:
     assert new_commits[0].get('reason') in ('local','fallback')
     assert result=='前文｜'+new_commits[0].get('text','')+'后文','A did not retain local transcript'
     print('B11 default drift: zero requests, local transcript retained, A filled once OK',flush=True)
    show(other[0])
    assert ed.inner_text()=='other-draft-marker'
    show(a)
    assert ed.inner_text()==result
    print('restored B model and global default to chat-only',flush=True)
   page.evaluate('''()=>{
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    window.tracks=[]
    navigator.mediaDevices.getUserMedia=async opts=>{
     const stream=await get(opts)
     tracks.push(stream.getAudioTracks()[0])
     return stream
    }
   }''')
   btn.click()
   if '--local' not in sys.argv:page.locator('.ds-confirm').click()
   state('listening')
   page.wait_for_function("()=>CSS.highlights.size>0")
   assert holds()==1
   before=len(dim())
   if native:
    assert not page.evaluate('document.hidden')
    window_state('minimized')
    page.wait_for_timeout(2500)
    during=len(dim())
    window_state('normal')
    page.wait_for_timeout(1600)
    print('native minimize: characters before/hidden/returned',before,during,len(dim()),flush=True)
    assert during>before and len(dim())>during
    tab=page.context.new_page()
    tab.bring_to_front()
    page.wait_for_timeout(650)
    assert page.evaluate('document.hidden')
    page.bring_to_front()
    tab.close()
    assert page.evaluate('!document.hidden')
   else:
    # Synthetic visibility notifications only. Native minimize is checked separately.
    page.evaluate('''()=>{
     Object.defineProperty(document,'hidden',{configurable:true,value:true})
     document.dispatchEvent(new Event('visibilitychange'))
    }''')
    page.wait_for_timeout(1800)
    page.evaluate("()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}")
   state('listening')
   assert len(dim())>before
   for width in (460,1200):
    page.set_viewport_size({'width':width,'height':800})
    page.wait_for_timeout(400)
    state('listening')
   before=len(dim())
   show(other[0],True)
   btn.focus()
   page.keyboard.press('Escape')
   page.wait_for_timeout(150)
   assert btn.get_attribute('data-state')=='listening'
   assert page.evaluate("tracks.at(-1).readyState==='live'")
   ed.click(timeout=3500)
   page.keyboard.insert_text('unrelated')
   page.keyboard.press('Escape')
   assert ed.inner_text()=='unrelated'
   assert page.evaluate("tracks.at(-1).readyState==='live'")
   show(other[1],True)
   assert not ed.inner_text().strip()
   page.wait_for_timeout(1500)
   show(a)
   state('listening')
   assert len(dim())>before and ed.inner_text()=='前文｜'+dim()+'后文'
   assert page.evaluate("tracks.length===1 && tracks[0].readyState==='live'")
   print('visibility, resize, A-B-C-A and continuous capture OK',flush=True)
   show(other[0],True)
   ed.focus()
   page.keyboard.press('Control+Shift+m')
   state('idle')
   assert ed.inner_text()=='unrelated' and holds()==1
   assert page.evaluate("tracks[0].readyState==='ended'")
   show(a)
   assert holds()==0 and not dim()
   if '--local' in sys.argv:
    assert len(ed.inner_text())>before+5 and not requests
   else:
    assert len(requests)==1 and 'unrelated' not in json.dumps(requests)
    assert ed.inner_text()=='前文｜整理成功。后文'
    page.locator('.ds-restore').click()
   final=ed.inner_text()
   show(other[0])
   show(a)
   assert ed.inner_text()==final
   print('background shortcut, single commit and restore OK',flush=True)
   if '--local' not in sys.argv:
    seed()
    start()
    show(other[0],True)
    btn.click()
    page.locator('#dictation[data-state=polishing]').wait_for()
    show(a)
    state('polishing')
    page.locator('.ds-original').click()
    state('idle')
    assert holds()==0 and not dim() and len(requests)==2
    assert ed.inner_text().startswith('前文｜') and '整理成功。' not in ed.inner_text()
    print('return while refining, keep original OK',flush=True)
   seed()
   start()
   show(other[0],True)
   page.evaluate("()=>{if(document.activeElement&&document.activeElement.blur)document.activeElement.blur()}")
   assert page.evaluate("()=>!document.activeElement||!document.activeElement.closest||!document.activeElement.closest('[data-composer-card]')")
   page.keyboard.press('Control+Shift+m')
   state('idle')
   assert holds()==1 and page.evaluate("tracks.at(-1).readyState==='ended'")
   show(a)
   assert holds()==0 and not dim()
   print('background shortcut from B page focus OK',flush=True)
   if '--local' not in sys.argv:
    b11_branch(False)
    b11_branch(True)
    mark=len(requests)
    seed()
    start()
    assert page.evaluate('sid=>testSessions.changeModel(sid,"b-only")',a)
    state('idle')
    assert holds()==0 and page.evaluate("tracks.at(-1).readyState==='ended'")
    assert len(requests)==mark
    assert page.evaluate('sid=>testSessions.changeModel(sid,"chat-only")',a)
    page.wait_for_function("sid=>testSessions.selected(sid)==='chat-only'",arg=a)
    print('A own model change still stops without reassigning route OK',flush=True)
   show(other[0])
   seed()
   start()
   pre_leave=dim()
   show(a,True)
   if '--local' in sys.argv:page.wait_for_timeout(2200)
   btn.click()
   state('idle')
   assert holds(other[0])==1
   if '--local' in sys.argv:
    commits=page.evaluate("sid=>(window.__dictationCommits??[]).filter(c=>c.sessionId===sid)",other[0])
    assert commits and commits[-1]['reason']=='local'
    final_local=commits[-1]['text']
    assert final_local!=pre_leave,'background revisions did not change B local commit'
    seed()
    start()
    show(other[0],True)
    page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText.startsWith('前文｜')&&e.innerText.endsWith('后文')&&e.innerText!=='前文｜后文'}",timeout=8000)
    assert ed.inner_text()=='前文｜'+final_local+'后文','B local backfill did not match final commit'
    assert not requests and not page.locator('.ds-restore').count()
    assert holds(other[0])==0 and holds()==1
    assert page.evaluate("tracks.at(-1).readyState==='live'")
    btn.click()
    state('idle')
    assert not page.locator('.ds-restore').count()
    show(a)
    assert holds()==0 and not dim()
    print('local B pending backfill: raw text, no request, no restore entry, A continuous OK',flush=True)
   else:
    body=requests[-1]['messages'][-1]['content']
    raw_b=json.loads(body if isinstance(body,str) else body[0]['text'])['本次转写']
    seed()
    start()
    show(other[0],True)
    page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText==='前文｜整理成功。后文'}",timeout=8000)
    ed.evaluate("el=>el.focus()")
    page.keyboard.press('Control+z')
    page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText.startsWith('前文｜')&&e.innerText.endsWith('后文')&&!e.innerText.includes('整理成功。')}",timeout=4000)
    assert ed.inner_text()=='前文｜'+raw_b+'后文'
    assert holds(other[0])==0 and holds()==1
    assert page.evaluate("tracks.at(-1).readyState==='live'")
    btn.click()
    state('idle')
    show(a)
    assert holds()==0 and not dim()
    print('B pending write-back and own undo survive A recording OK',flush=True)
    show(other[0])
    seed()
    start()
    show(a,True)
    btn.click()
    state('idle')
    assert holds(other[0])==1
    seed()
    start()
    show(other[0],True)
    page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText==='前文｜整理成功。后文'}",timeout=8000)
    page.evaluate('sid=>testSessions.cycleAttachment(sid)',other[0])
    page.wait_for_timeout(300)
    probe=page.evaluate("""()=>{
     const ed=document.querySelector('[contenteditable=true]')
     const before=ed.innerText
     window.__undoProbe=null
     const probe=e=>{
      window.__undoProbe={key:e.key,code:e.code,ctrlKey:e.ctrlKey}
      e.preventDefault();e.stopImmediatePropagation()
      window.removeEventListener('keydown',probe,true)
     }
     window.addEventListener('keydown',probe,true)
     const event=new KeyboardEvent('keydown',{key:'z',code:'KeyZ',ctrlKey:true,bubbles:true,cancelable:true})
     ed.dispatchEvent(event)
     return {probe:window.__undoProbe,text:ed.innerText,before,defaultPrevented:event.defaultPrevented}
    }""")
    assert probe['probe'],'host undo probe was not reached'
    assert probe['text']==probe['before']=='前文｜整理成功。后文','B text did not stay unchanged'
    assert holds(other[0])==0 and holds()==1
    assert page.evaluate("tracks.at(-1).readyState==='live'")
    btn.click()
    state('idle')
    assert not page.locator('.ds-restore').count()
    show(a)
    assert holds()==0 and not dim()
    print('attachment change invalidates B recovery before host undo, A continuous OK',flush=True)
    show(other[0])
    seed()
    start()
    show(a,True)
    btn.click()
    state('idle')
    assert holds(other[0])==1
    body=requests[-1]['messages'][-1]['content']
    raw_b=json.loads(body if isinstance(body,str) else body[0]['text'])['本次转写']
    seed()
    start()
    show(other[0],True)
    page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText==='前文｜整理成功。后文'}",timeout=8000)
    page.set_viewport_size({'width':460,'height':800})
    page.wait_for_timeout(300)
    assert page.locator('.ds-restore').count()==1 and page.locator('.ds-restore').is_visible()
    assert page.locator('#dictation').get_attribute('data-state')=='listening'
    assert page.locator('#dictation').is_visible() and page.locator('.ds-voice time').is_visible()
    assert page.locator('.ds-voice').get_attribute('aria-busy')=='false'
    assert page.locator('.ds-voice time').count()==1
    page.locator('.ds-restore').click()
    page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText.startsWith('前文｜')&&e.innerText.endsWith('后文')&&!e.innerText.includes('整理成功。')}",timeout=4000)
    assert ed.inner_text()=='前文｜'+raw_b+'后文','B restore did not keep raw transcript'
    assert not page.locator('.ds-restore').count()
    assert holds(other[0])==0 and holds()==1
    assert page.evaluate("tracks.at(-1).readyState==='live'")
    page.set_viewport_size({'width':1200,'height':800})
    page.wait_for_timeout(200)
    btn.click()
    state('idle')
    show(a)
    assert holds()==0 and not dim()
    print('model B restore button actionable during A recording in narrow window OK',flush=True)
   show(other[0])
   seed()
   start()
   show(a,True)
   btn.click()
   state('idle')
   assert holds(other[0])==1
   if '--local' in sys.argv:
    commits=page.evaluate("sid=>(window.__dictationCommits??[]).filter(c=>c.sessionId===sid)",other[0])
    assert commits and commits[-1]['reason']=='local'
    expected_copy=commits[-1]['text']
   else:
    body=requests[-1]['messages'][-1]['content']
    expected_copy=json.loads(body if isinstance(body,str) else body[0]['text'])['本次转写']
   page.evaluate('sid=>testSessions.change(sid)',other[0])
   show(other[0])
   assert page.locator('.ds-copy').count()==1 and holds(other[0])==0
   assert ed.inner_text()=='changed'
   show(a)
   seed()
   start()
   show(other[0],True)
   page.set_viewport_size({'width':460,'height':800})
   page.wait_for_timeout(300)
   assert page.locator('.ds-copy').count()==1 and page.locator('.ds-copy').is_visible()
   assert page.locator('#dictation').get_attribute('data-state')=='listening'
   assert page.locator('#dictation').is_visible() and page.locator('.ds-voice time').is_visible()
   assert page.locator('.ds-voice').get_attribute('aria-busy')=='false'
   assert page.locator('.ds-voice time').count()==1
   page.evaluate('()=>{window.copied=0;navigator.clipboard.writeText=async text=>{window.copied=text.length}}')
   page.locator('.ds-copy').click()
   page.locator('.ds-copy').wait_for(state='detached')
   assert page.evaluate('()=>window.copied')==len(expected_copy),'copied transcript length mismatch'
   assert page.evaluate("tracks.at(-1).readyState==='live'") and holds()==1
   assert ed.inner_text()=='changed'
   page.set_viewport_size({'width':1200,'height':800})
   page.wait_for_timeout(200)
   btn.click()
   state('idle')
   show(a)
   assert holds()==0 and not dim()
   print('B conflict copy actionable during A recording in narrow window OK',flush=True)
   seed()
   start()
   show(other[1],True)
   page.evaluate('sid=>testSessions.change(sid)',a)
   btn.click()
   state('idle')
   show(a)
   assert ed.inner_text()=='changed'
   # A pending copy must not hide a later, independent restore action.
   if '--local' not in sys.argv:
    seed()
    start()
    btn.click()
    state('idle')
    page.locator('.ds-restore').wait_for(timeout=4000)
    assert page.locator('.ds-copy').count()==1
   page.evaluate('()=>{navigator.clipboard.writeText=async text=>{window.copied=text.length}}')
   page.locator('.ds-copy').click()
   page.locator('.ds-copy').wait_for(state='detached')
   assert page.evaluate('()=>window.copied>0')
   assert holds()==0
   seed()
   start()
   show(other[1],True)
   page.evaluate('sid=>testSessions.cycleAttachment(sid)',a)
   btn.click()
   state('idle')
   show(a)
   assert page.locator('.ds-copy').count()==1 and holds()==0
   page.locator('.ds-copy').click()
   print('background button and conflicting draft OK',flush=True)
   seed()
   start()
   show(other[1],True)
   page.evaluate("tracks.at(-1).dispatchEvent(new Event('ended'))")
   state('idle')
   show(a)
   assert len(ed.inner_text())>5 and holds()==0
   # Leave before the first character appears; buffered revisions must be
   # applied once when A remounts, without restarting capture.
   seed()
   btn.click()
   state('listening')
   assert not dim()
   show(other[0],True)
   page.wait_for_timeout(2500)
   show(a)
   page.wait_for_function("()=>{const e=document.querySelector('[contenteditable=true]');return e&&e.innerText.startsWith('前文｜')&&e.innerText.endsWith('后文')&&e.innerText!=='前文｜后文'}",timeout=8000)
   state('listening')
   assert holds()==1 and dim()
   btn.click()
   state('idle')
   assert holds()==0 and not dim()
   # A's result waits while B starts a fresh round; returning to A restores
   # A's completed result while B keeps recording, and A can stop B.
   seed()
   start()
   show(other[0],True)
   btn.click()
   state('idle')
   assert holds(a)==1 and holds(other[0])==0
   btn.click()
   state('listening')
   assert holds(a)==1 and holds(other[0])==1
   show(a)
   page.wait_for_function('label=>document.querySelector("#dictation")?.ariaLabel===label',arg=ui['action.background'],timeout=5000)
   assert page.locator('.ds-voice').get_attribute('aria-busy')=='false'
   assert holds(a)==0 and holds(other[0])==1
   assert ed.inner_text().startswith('前文｜') and ed.inner_text().endswith('后文') and ed.inner_text()!='前文｜后文'
   btn.click()
   state('idle')
   assert holds(a)==0 and holds(other[0])==1
   show(other[0])
   assert holds(other[0])==0
   show(a)
   print('no-first-character leave and pending A with new B round OK',flush=True)
   start()
   if '--local' not in sys.argv:
    show(other[0],True)
    ed.click()
    ed.evaluate("el=>{el.focus();getSelection().selectAllChildren(el)}")
    page.keyboard.insert_text('fixture-message')
    page.keyboard.press('Enter')
    page.wait_for_function("()=>!document.querySelector('[contenteditable=true]')?.innerText.trim()",timeout=6000)
    for _ in range(100):
     if any('fixture-message' in json.dumps(body) for body in requests):break
     page.wait_for_timeout(100)
    assert any('fixture-message' in json.dumps(body) for body in requests)
    assert page.evaluate("tracks.at(-1).readyState==='live'") and holds()==1
    print('B sent to local scripted provider, A still recording',flush=True)
   page.evaluate("window.dispatchEvent(new Event('pagehide'))")
   assert page.evaluate("tracks.every(t=>t.readyState==='ended')") and holds()==0
   if '--local' in sys.argv:assert not requests
   assert not errors,errors
   print('device interruption, page teardown and release OK',flush=True)
   print('PASS background',len(requests))
   if native:cdp.send('Browser.close')
   sys.exit(0)
  page.screenshot(path=lab/'initial.png')
  btn.wait_for(timeout=30000)
  page.wait_for_timeout(800)
  seed()

  assert ed.inner_text()=='前文｜后文'
  if '--dark' in sys.argv:
   page.set_viewport_size({'width':440,'height':810})
   page.wait_for_timeout(500)
  check_language(language)
  shot('idle')
  x=btn.bounding_box()['x']
  btn.click()
  panel=page.locator('.ds-popup[data-panel]')
  approval='dsh-local-dictation:editing:v1:["lab","lab-only"]'
  def remembered():
   return page.evaluate("key=>localStorage.getItem(key)",approval)
  if '--local' not in sys.argv:
   panel.wait_for()
   assert 'lab / lab-only' in panel.inner_text()
   page.screenshot(path=lab/'consent.png')
   panel.get_by_text(ui['action.later'],exact=True).click()
   assert not remembered()
   seed()
   page.keyboard.press('Control+Shift+m')
   page.locator('.ds-confirm').click()
  assert '++' not in btn.get_attribute('aria-description')
  state('listening')
  assert not panel.count()
  assert remembered()==(None if '--local' in sys.argv else '1')
  page.wait_for_timeout(3500)
  shot('listening')
  print('listening',len(dim()),'characters',page.locator('time').last.inner_text(),flush=True)
  if '--languages' in sys.argv:
   for lang in languages:
    switch(lang,'action.stop')
    state('listening')
    announcement='mode.unavailable' if '--local' in sys.argv else 'a11y.live'
    assert messages(lang)[announcement] in page.locator('.ds-voice .ds-sr').inner_text()
    assert dim() and abs(btn.bounding_box()['x']-x)<1,lang
    if '--local' in sys.argv:assert messages(lang)['mode.unavailable'] in page.locator('.ds-voice').inner_text()
  assert dim() and not requests and abs(btn.bounding_box()['x']-x)<1
  assert page.locator('[data-dictation-blocked]').count()==1
  if '--local' in sys.argv:assert ui['mode.unavailable'] in page.locator('.ds-voice').inner_text()
  assert ed.evaluate("""el=>el.innerText=='前文｜'+[...CSS.highlights.values()].flatMap(v=>[...v].map(r=>r.toString())).join('')+'后文'""")
  page.locator('[data-dictation-blocked]').evaluate('b=>b.click()')
  state('listening')
  assert not requests
  ed.focus()
  page.keyboard.down('Enter')
  page.keyboard.press('Shift')
  if '--local' in sys.argv:
   state('idle')
   assert not requests and not dim(),len(requests)
  else:
   page.locator('#dictation[data-state=polishing], #dictation[data-state=idle]').first.wait_for()
   assert page.locator('.ds-voice').get_attribute('aria-busy')=='true'
   assert btn.get_attribute('data-state')=='polishing',(len(requests),page.locator('.ds-popup').all_inner_texts())
   page.locator('.ds-original, #dictation[data-state="idle"]').first.wait_for()
   assert page.locator('.ds-original').count(),(len(requests),page.locator('.ds-popup').all_inner_texts(),errors)
   assert page.locator('.ds-original').inner_text()==ui['action.original']
   shot('polishing')
   before=ed.inner_text()
   page.locator('.ds-original').click()
   state('idle')
   page.wait_for_timeout(1650)
   assert ed.inner_text()==before and not dim() and len(requests)==1
  assert page.evaluate("""()=>!document.querySelector('[contenteditable=true]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',repeat:true,bubbles:true,cancelable:true}))""")
  page.keyboard.up('Enter')
  assert not page.locator('.ds-restore').count()
  print('first OK',flush=True)
  if '--local' not in sys.argv:
   for n in (2,3,4):
    seed()
    start()
    btn.click()
    state('idle')
    assert len(requests)==n and not dim()
    assert all(req['model']=='lab-only' for req in requests)
    body=requests[-1]['messages'][-1]['content']
    transcript=json.loads(body if isinstance(body,str) else body[0]['text'])['本次转写']
    expected='整理成功。' if n!=3 else transcript
    page.wait_for_timeout(250)
    print('commit',n,len(expected),len(ed.inner_text()),page.locator('.ds-popup').all_inner_texts(),flush=True)
    shot('commit'+str(n))
    assert ed.inner_text()=='前文｜'+expected+'后文'
    restore=page.locator('.ds-restore')
    if n==3:
     assert not restore.count()
    else:
     assert restore.inner_text()==ui['action.restore']
     assert abs(btn.bounding_box()['x']-x)<1
     assert page.locator('.ds-voice').get_attribute('aria-busy')=='false'
     if n==2:restore.click()
     else:
      ed.focus()
      page.keyboard.press('Control+z')
     assert ed.inner_text()=='前文｜'+transcript+'后文'
     assert not restore.count() and len(requests)==n
   seed()
   start()
   btn.click()
   page.locator('#dictation[data-state=polishing], #dictation[data-state=idle]').first.wait_for()
   assert page.locator('.ds-voice').get_attribute('aria-busy')=='true'
   assert btn.get_attribute('data-state')=='polishing',(len(requests),page.locator('.ds-popup').all_inner_texts())
   page.keyboard.press('Escape')
   page.wait_for_timeout(800)
   assert ed.inner_text()=='前文｜后文' and not dim()
  seed()
  start()
  page.keyboard.press('Escape')
  state('idle')
  assert ed.inner_text()=='前文｜后文' and not dim()
  page.wait_for_timeout(400)
  seed()
  page.keyboard.down('Shift')
  page.keyboard.press('ArrowRight')
  page.keyboard.up('Shift')
  start()
  page.keyboard.press('Escape')
  state('idle')
  page.wait_for_timeout(300)
  assert ed.inner_text()=='前文｜后文' and page.evaluate('getSelection().toString()')=='后'
  seed()
  page.keyboard.press('Control+Shift+m')
  state('listening')
  page.wait_for_function("()=>[...CSS.highlights.keys()].some(k=>k.startsWith('dsh-dictation-'))")
  page.keyboard.insert_text('手改')
  state('idle')
  manual=ed.inner_text()
  page.wait_for_timeout(500)
  assert '手改' in manual and ed.inner_text()==manual and not dim()
  # Reload creates a fresh plugin instance. Starting again must skip the panel.
  page.reload()
  btn.wait_for(timeout=35000)
  page.wait_for_timeout(1500)
  if intro.count():page.keyboard.press('Escape')
  seed()
  start()
  assert not panel.count()
  if '--local' not in sys.argv:assert ui['mode.unavailable'] not in page.locator('.ds-voice').inner_text()
  page.keyboard.press('Escape')
  state('idle')
  print('restart OK',flush=True)
  # Only the error and setup cases stub browser APIs. The earlier sessions
  # run through the actual audio worklet, local endpoint, worker and DSH.
  page.evaluate("""()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError')}}""")
  btn.click()
  page.get_by_text(ui['error.micDenied'],exact=True).wait_for()
  page.wait_for_timeout(3250)
  page.mouse.move(0,0)
  btn.hover()
  assert ui['error.micDenied'] not in page.locator('.ds-popup').inner_text()
  if '--languages' in sys.argv:
   for lang in languages:
    switch(lang)
    page.route('**/dictation/local?sessionId=*',lambda route:route.fulfill(status=409),times=1)
    btn.click()
    page.get_by_text(messages(lang)['error.busy'],exact=True).wait_for(timeout=5000)
  page.evaluate("key=>localStorage.removeItem(key)",approval)
  target={} if '--local' in sys.argv else {'X-Dictation-Route':quote(json.dumps(dict(provider='lab',model='lab-only')))}
  page.route('**/dictation/local?sessionId=*',lambda route:route.fulfill(status=428,headers=target,body='615000000'),times=1)
  btn.click()
  install=page.get_by_text(ui['action.download'] if '--local' in sys.argv else ui['action.downloadEdit'],exact=True)
  install.wait_for()
  page.screenshot(path=lab/'setup.png')
  if '--languages' in sys.argv:
   for lang in languages:
    switch(lang)
    copy=messages(lang)
    assert panel.get_attribute('aria-label')==copy['setup.title'],lang
    assert copy['setup.languages'] in panel.inner_text(),lang
    if '--local' not in sys.argv:assert copy['setup.privacy'].replace('{model}','lab / lab-only') in panel.inner_text(),lang
    assert panel.locator('.ds-confirm').inner_text()==copy['action.download' if '--local' in sys.argv else 'action.downloadEdit']
    assert panel.evaluate('el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth'),lang
    panel.screenshot(path=lab/('setup-'+lang+'.png'))
  page.evaluate("""()=>{
   const previous=window.fetch
   window.fetch=(url,opts)=>{
    if(opts?.headers?.['X-Dictation-Model']!=='download')return previous(url,opts)
    window.fetch=previous
    return new Response(new ReadableStream({start(controller){
     controller.enqueue(new TextEncoder().encode(JSON.stringify({left:300000000,total:615000000})+String.fromCharCode(10)))
     opts.signal.addEventListener('abort',()=>controller.close())
    }}))
   }
  }""")
  install.click()
  page.get_by_text('51%',exact=True).wait_for()
  if '--languages' in sys.argv:
   for lang in languages:
    switch(lang,'action.cancelDownload')
    assert panel.get_attribute('aria-label')==messages(lang)['download.title']
    assert panel.locator('progress').evaluate('el=>Math.floor(el.value*100)')==51
    assert panel.locator('button').inner_text()==messages(lang)['action.cancel']
   print('eight locales OK',flush=True)
  page.get_by_text(ui['action.cancel'],exact=True).click()
  state('idle')
  assert not remembered()
  page.route('**/dictation/local?sessionId=*',lambda route:route.fulfill(status=428,headers={**target,'X-Dictation-Resume':'1'},body='300000000'),times=1)
  btn.click()
  resume=page.get_by_text(ui['action.resume'] if '--local' in sys.argv else ui['action.resumeEdit'],exact=True)
  resume.wait_for()
  page.route('**/dictation/local',lambda route:route.fulfill(status=200,body='{"total":615000000,"left":300000000}\n{"done":true}\n'),times=1)
  resume.click()
  page.get_by_text(ui['notice.ready'],exact=True).wait_for()
  state('idle')
  assert remembered()==(None if '--local' in sys.argv else '1')
  assert not errors,errors
  if '--local' in sys.argv:assert not requests
  else:assert requests and all(req['model']=='lab-only' for req in requests)
  (lab/'web-result.json').write_text(json.dumps(dict(
   requests=len(requests),models=sorted(set(req['model'] for req in requests)),
   locales=languages if '--languages' in sys.argv else [language])),encoding='utf8')
  print('PASS',len(requests))
finally:
 if 'chrome' in globals():
  try:chrome.wait(timeout=3)
  except subprocess.TimeoutExpired:chrome.terminate()
 proc.terminate()
 proc.wait(timeout=15)
 server.shutdown()
