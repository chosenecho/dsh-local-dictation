import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {makeDraft,undoTranscript} from '../client/draft.ts'
import {Session} from '../client/session.mjs'
import {approvalKey,approved,remember} from '../client/approval.mjs'
import {capture} from '../client/capture.ts'
import {forgetSession} from '../client/background.mjs'

function stub(t,name,value){
 const old=Object.getOwnPropertyDescriptor(globalThis,name)
 Object.defineProperty(globalThis,name,{configurable:true,value})
 t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name])
}

test('沿用旧授权，区分接收方，存储不可写时仅本次运行复用',async t=>{
 const key=approvalKey('a','m')
 const store=new Map([['dsh-local-dictation:editing:v1:["a","m"]','1']])
 stub(t,'localStorage',{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)})
 assert.ok(approved(key))
 assert.ok(!approved(approvalKey('b','m')))
 assert.ok(!approved(approvalKey('a','n')))
 assert.ok(remember(approvalKey('a','n')))
 localStorage.setItem=()=>{throw Error()}
 assert.equal(remember(approvalKey('b','m')),false)
 assert.ok(approved(approvalKey('b','m')))
 const restart=await import('../client/approval.mjs?restart')
 assert.ok(restart.approved(key)&&restart.approved(approvalKey('a','n')))
 assert.ok(!restart.approved(approvalKey('b','m')))
})

function fixture(t){
 const chip={nodeType:1,hasAttribute:()=>true,source:{id:'pdf'}}
 const node={nodeType:3,data:'左旧右',get length(){return this.data.length}}
 const editor=Object.assign(new EventTarget(),{isConnected:true,isContentEditable:true,childNodes:[{hasAttribute:()=>false,childNodes:[chip,node]}],contains:el=>el===editor||el===node})
 const selection=[]
 stub(t,'document',Object.assign(new EventTarget(),{activeElement:editor,head:{append(){}},createElement:()=>({remove(){}})}))
 stub(t,'CSS',{highlights:new Map()})
 stub(t,'Highlight',class extends Array{})
 const cursor={anchorNode:node,anchorOffset:0,isCollapsed:true,setBaseAndExtent:(...args)=>selection.push(args)}
 stub(t,'window',Object.assign(new EventTarget(),{Highlight,getSelection:()=>cursor}))
 stub(t,'Range',class{setStart(n,i){this.a=i} setEnd(n,i){this.b=i}})
 stub(t,'MutationObserver',class{observe(){} takeRecords(){} disconnect(){}})
 let rev=0,owner=true
 const writes=[]
 const actions={
  captureInsertion:()=>({start:2,end:3,draftRev:rev}),
  insertText(text,{start,end,draftRev}){
   assert.equal(draftRev,rev++)
   assert.ok(start>=2&&end<=node.length)
   writes.push([start,end])
   node.data=node.data.slice(0,start-1)+text+node.data.slice(end-1)
   return true
  }
 }
 const open=span=>makeDraft(editor,actions,span,()=>owner)
 return {editor,node,open,actions,chip,selection,cursor,writes,edit(){rev++},switch(){owner=false}}
}
const raw='改口😀含尾字'
function finalize(f,text='定稿',reason='polished'){
 let entry
 const r=new Session(()=>{},(_msg,_unmount,value)=>entry=value)
 r.draft=f.open()
 r.stream={send(){},dispose(){}}
 r.listening(()=>{})
 r.accept({type:'partial',rev:1,segment:0,text:'改口😀'})
 r.stopRecording(15000)
 r.accept({type:'partial',rev:2,segment:1,text:'含尾字'})
 assert.equal(f.node.data,'左'+raw+'右')
 assert.equal([...CSS.highlights.values()][0][0].b,1+raw.length)
 r.accept({type:'polishing',raw})
 r.accept({type:'commit',rev:3,text,reason})
 assert.equal(CSS.highlights.size,0)
 return entry
}
test('快速定稿后按钮与 Ctrl+Z 各自只恢复一次，保留尾字、引用和前后文字',t=>{
 for(const keyboard of [false,true]){
  const f=fixture(t)
  const entry=finalize(f)
  assert.equal(f.node.data,'左定稿右')
  let handled=0
  const e={code:'KeyZ',ctrlKey:true,target:f.editor,preventDefault(){handled++},stopImmediatePropagation(){handled++}}
  for(const override of [{isComposing:true},{target:{}},{shiftKey:true},{ctrlKey:false}]){
   assert.equal(undoTranscript({...e,...override},entry),false)
  }
  assert.ok(keyboard?undoTranscript(e,entry):entry.restore())
  assert.equal(handled,keyboard?2:0)
  assert.equal(entry.restore(),false)
  assert.equal(f.node.data,'左'+raw+'右')
  assert.equal(f.editor.childNodes[0].childNodes[0],f.chip)
  assert.deepEqual(f.writes.at(-1),[2,4])
 }
})
test('澄清后恢复同文、发送、切会话、锁定和失去范围均不能复用旧恢复',t=>{
  for(const invalidate of [f=>{f.edit();f.edit()},f=>f.switch(),f=>f.editor.isContentEditable=false,
   f=>f.editor.isConnected=false,f=>f.node.data='左手改右',f=>{f.node.data='';f.edit()}]){
  const f=fixture(t)
  const entry=finalize(f)
  invalidate(f)
  assert.equal(entry.restore(),false)
  assert.equal(f.writes.length,3)
 }
})
test('无改动和回退不提供恢复，跨引用与跨行选区开麦前拒绝',t=>{
  for(const reason of ['polished','fallback','original'])assert.equal(finalize(fixture(t),raw,reason),undefined)
  const f=fixture(t)
  assert.throws(()=>f.open({start:2,end:2,draftRev:1}),/draftRestart/)
  assert.equal(CSS.highlights.size,0)
  assert.throws(()=>f.open({start:0,end:1,draftRev:0}),/selection/)
  f.node.data='左\n右'
  assert.throws(()=>f.open(),/selection/)
  assert.equal(CSS.highlights.size,0)
  assert.equal(f.writes.length,0)
})
test('原选区只在首批有效文字到达时替换一次，空光标插入不清除相邻文字',async t=>{
  const f=fixture(t)
  const selected=f.open()
  selected.updatePartial({segment:0,text:''})
  assert.equal(f.node.data,'左旧右')
  assert.equal(f.writes.length,0)
  assert.equal(CSS.highlights.size,0)
  selected.updatePartial({segment:0,text:'改'})
  assert.equal(f.node.data,'左改右')
  assert.deepEqual(f.writes,[[2,3]])
  assert.equal(CSS.highlights.size,1)
  selected.updatePartial({segment:1,text:'尾'})
  assert.equal(f.node.data,'左改尾右')
  assert.deepEqual(f.writes,[[2,3],[3,3]])
  selected.close(true)
  await Promise.resolve()
  assert.equal(f.node.data,'左旧右')
  assert.deepEqual(f.selection.at(-1),[f.node,1,f.node,2])
  const g=fixture(t)
  const inserted=g.open({start:2,end:2,draftRev:0})
  inserted.updatePartial({segment:0,text:'新'})
  assert.equal(g.node.data,'左新旧右')
  assert.deepEqual(g.writes,[[2,2]])
  assert.equal(CSS.highlights.size,1)
  inserted.close(true)
  assert.equal(g.node.data,'左旧右')
  assert.deepEqual(g.writes,[[2,2],[2,3]])
})
test('Esc 只撤回听写范围并恢复原选区，手改后拒绝写入',async t=>{
 const f=fixture(t),draft=f.open()
 draft.updatePartial({segment:0,text:raw})
 draft.close(true)
 await Promise.resolve()
 assert.equal(f.node.data,'左旧右')
 assert.deepEqual(f.selection[0],[f.node,1,f.node,2])
 const next=f.open()
 next.updatePartial({segment:0,text:raw})
 f.edit()
 assert.throws(()=>next.close(true),/draftChanged/)
 assert.equal(f.node.data,'左'+raw+'右')
 assert.equal(CSS.highlights.size,0)
})
async function cancelFromButton(t){
 const f=fixture(t),draft=f.open(),button={}
 draft.updatePartial({segment:0,text:raw})
 document.activeElement=button
 draft.close(true)
 await Promise.resolve()
 assert.equal(document.activeElement,button)
 assert.equal(f.node.data,'左旧右')
 assert.equal(f.selection.length,0)
 return f
}
async function returnByTab(f){
 window.dispatchEvent(Object.assign(new Event('keydown'),{key:'Tab',shiftKey:true}))
 document.activeElement=f.editor
 f.editor.dispatchEvent(new Event('focus'))
 f.editor.dispatchEvent(new Event('focusin'))
 await Promise.resolve()
}
test('V3 按钮上撤回不抢焦点，键盘回到同一草稿只恢复一次原选区',async t=>{
 const f=await cancelFromButton(t)
 // Shift+Tab visits the quote's remove button before the editor itself.
 document.activeElement=f.chip
 f.editor.dispatchEvent(new Event('focusin'))
 assert.equal(f.selection.length,0)
 await returnByTab(f)
 assert.deepEqual(f.selection,[[f.node,1,f.node,2]])
 assert.equal(f.editor.childNodes[0].childNodes[0],f.chip)
 document.activeElement={}
 await returnByTab(f)
 assert.equal(f.selection.length,1)
 assert.equal(f.writes.length,2)
})
test('V3 点击、新选区、移动光标、版本或范围变化、切会话均放弃旧选区',async t=>{
 for(const change of [
  f=>f.editor.dispatchEvent(new Event('pointerdown')),
  f=>{f.cursor.isCollapsed=false},
  f=>{f.cursor.anchorOffset=2},
  f=>f.edit(),
  f=>{f.node.data='左新右'},
  f=>f.switch(),
  f=>{f.editor.isConnected=false},
 ]){
  const f=await cancelFromButton(t)
  change(f)
  await returnByTab(f)
  assert.equal(f.selection.length,0)
  assert.equal(f.writes.length,2)
  for(const type of ['focus','focusin','pointerdown'])assert.equal(getEventListeners(f.editor,type).length,0)
 }
})
test('取消麦克风权限等待后，迟到的音轨立即停止',async t=>{
 const wait=Promise.withResolvers(),asked=Promise.withResolvers()
 let stopped=0,closed=0
 stub(t,'AudioContext',class{audioWorklet={addModule:async()=>{}};async close(){closed++}})
 stub(t,'navigator',{mediaDevices:{getUserMedia(){asked.resolve();return wait.promise}}})
 const ctrl=new AbortController()
 const pending=capture(ctrl.signal,assert.fail,assert.fail,{})
 await asked.promise
 ctrl.abort()
 wait.resolve({getTracks:()=>[{stop(){stopped++}}]})
 await assert.rejects(pending,{name:'AbortError'})
 assert.equal(stopped,1)
 assert.equal(closed,1)
})

test('活动区统一报告忙碌状态，窄窗恢复释放普通命令，使用原文从整理起算',async t=>{
 const {transformSync}=await import('esbuild')
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const source=readFileSync(new URL('../client/controls.ts',import.meta.url),'utf8')
 const code=transformSync(source,{loader:'ts',format:'cjs'}).code
 // Exercise the actual component with a minimal hook runner and a controllable clock.
 const values=[],effects=[]
 let cursor=0,now=0,timeout,expanded=false
 const react={
  createElement:(type,props,...children)=>({type,props,children}),
  useState(initial){
   const i=cursor++
   if(!(i in values))values[i]=initial
   return [values[i],v=>values[i]=v]
  },
  useLayoutEffect(fn,deps){
   const i=cursor++,prev=effects[i]
   if(prev&&deps.every((d,k)=>d===prev.deps[k]))return
   prev?.cleanup?.()
   effects[i]={deps,cleanup:fn()}
  }
 }
 const module={}
 runInNewContext(code,{module,require:()=>react,
  performance,
  ResizeObserver:class{constructor(fn){this.observe=()=>fn([{contentRect:{width:440}}])}},
  setTimeout(fn,ms){timeout={fn,at:now+ms};return timeout},
  clearTimeout(id){if(id===timeout)timeout=null}
 })
 const anchor={current:{closest(){return {}}}}
 const onActiveChange=v=>expanded=v
 let lastView
 function renderView(status,restore=null,extra={}){
  cursor=0
  if(timeout&&now>=timeout.at){timeout.fn();timeout=null}
  return module.exports.Controls({status,t:k=>k,anchor,restore,onActiveChange,...extra})
 }
 function render(status,restore=null,extra={}){
  const view=renderView(status,restore,extra)
  lastView=view
  assert.equal(view.props['aria-busy'],!extra.background&&['starting','listening','draining','polishing'].includes(status))
  return view.children.filter(c=>c?.type==='button').map(c=>c.children[0])
 }
 render('idle')
 render('starting')
 assert.ok(expanded)
 render('listening')
 render('draining')
 now=3100
 assert.ok(!render('draining').includes('action.original'))
 render('polishing')
 now+=1999
 assert.ok(!render('polishing').includes('action.original'))
 now++
 assert.ok(render('polishing').includes('action.original'))
 assert.ok(render('idle',()=>{}).includes('action.restore'))
 assert.equal(expanded,false)
 render('download')
 assert.ok(expanded)
  const background={background:true,restore:()=>{},original:()=>{}}
  const bgButtons=render('listening',null,background)
  assert.ok(bgButtons.includes('action.restore'))
  assert.equal(expanded,false)
 assert.equal(lastView.props['aria-busy'],false)
 const mic=lastView.children.find(c=>c?.props?.id==='dictation')
 assert.equal(mic.props['aria-label'],'action.background')
 assert.equal(mic.props['disabled'],false)
 assert.equal(mic.props['data-state'],'listening')
 assert.ok(!lastView.children.some(c=>c?.props?.className==='ds-stage'))
 const started=performance.now()-5000
 render('polishing',null,{...background,polishingAt:started})
 render('polishing',null,{...background,polishingAt:started})
 now++
 assert.ok(!render('polishing',null,{...background,polishingAt:started}).includes('action.original'))
 assert.equal(expanded,false)
 assert.equal(lastView.props['aria-busy'],false)
 const idle=render('idle',()=>{})
 assert.ok(idle.includes('action.restore'))
 const bg=renderView('listening',null,{background:true,shortcut:'Ctrl+M'})
 assert.equal(bg.props['aria-busy'],false)
 assert.equal(bg.children.find(c=>c?.type==='button'&&c.props.id==='dictation').props['aria-label'],'action.background')
 assert.ok(!bg.children.some(c=>c?.type==='button'&&c.props.className==='ds-original'))
 render('polishing',null,{background:true})
 now+=2001
 const backgroundPolishing=renderView('polishing',null,{background:true})
 assert.equal(backgroundPolishing.props['aria-busy'],false)
 assert.ok(!backgroundPolishing.children.some(c=>c?.type==='button'&&c.props.className==='ds-original'))
})

test('收尾超时保留可见文字，整理超时保留完整原文，旧流无法再写',t=>{
 for(const polishing of [false,true]){
  const f=fixture(t)
  let release
  const r=new Session(()=>{},msg=>release=msg)
  r.draft=f.open()
  r.stream={send(){},dispose(){}}
  r.listening(()=>{})
  r.accept({type:'partial',segment:0,text:'前半',rev:1})
  let expire
  const timer=t.mock.method(globalThis,'setTimeout',(fn,ms)=>{assert.equal(ms,15000);expire=fn})
  r.stopRecording(15000)
  timer.mock.restore()
  if(polishing)r.accept({type:'polishing',raw})
  expire()
  r.accept({type:'commit',rev:2,text:'过期',reason:'polished'})
  assert.equal(f.node.data,polishing?'左'+raw+'右':'左前半右')
  assert.deepEqual(release,polishing?'notice.original':{key:'notice.kept',reason:'error.finishTimeout'})
 }
})

function background(t){
 const f=fixture(t),draft=f.open()
 const events=[],releases=[]
 const r=new Session(s=>events.push(s),(message,unmount,recovery)=>{releases.push({message,unmount,recovery});events.push('released')})
  r.draft=draft
  r.stream={send(){},dispose(){}}
  r.listening(()=>{})
  t.after(()=>r.finish())
  const attach=()=>draft.attach(f.editor,f.actions,()=>true)
  const partial=(segment,text,rev)=>r.accept({type:'partial',segment,text,rev})
  return {...f,draft,r,attach,partial,events,releases}
}
test('后台修订按片段合并，重新挂载只替换一次，之后仍可撤回',t=>{
 const {draft,r,attach,partial,node,writes}=background(t)
 partial(0,'改',1)
 draft.detach()
 assert.equal(CSS.highlights.size,0)
 partial(1,'尾字',2)
 partial(0,'改口😀含',3)
 partial(0,'过期',2)
 assert.equal(node.data,'左改右')
 attach()
 assert.equal(node.data,'左'+raw+'右')
 assert.equal(writes.length,2)
 assert.equal(CSS.highlights.size,1)
 draft.detach()
 attach()
 assert.equal(writes.length,2)
 partial(1,'新尾字',4)
 assert.equal(node.data,'左改口😀含新尾字右')
 r.finish(true)
 assert.equal(node.data,'左旧右')
})
test('首字前离开，后台定稿和恢复原文都只改原选区一次',t=>{
 const {draft,r,attach,partial,node,writes}=background(t)
 draft.detach()
 partial(0,raw,1)
 r.stopRecording(15000)
 r.accept({type:'polishing',raw})
 r.accept({type:'commit',rev:2,text:'整理稿',reason:'polished'})
 assert.equal(node.data,'左旧右')
 assert.equal(draft.transcript,raw)
 const restore=attach()
 assert.equal(node.data,'左整理稿右')
 assert.deepEqual(writes,[[2,3]])
 assert.equal(CSS.highlights.size,0)
 assert.ok(restore.restore())
 assert.equal(node.data,'左'+raw+'右')
 assert.ok(!restore.restore())
})
test('首字前离开再返回时仍在录音，仅在返回后按原选区写入最新修订',t=>{
 const {draft,r,attach,partial,node,writes}=background(t)
 draft.detach()
 assert.equal(writes.length,0)
 const restored=attach()
 assert.equal(restored,undefined)
 assert.equal(node.data,'左旧右')
 assert.equal(CSS.highlights.size,0)
 partial(0,'改口😀含',1)
 assert.equal(node.data,'左改口😀含右')
 assert.deepEqual(writes,[[2,3]])
 assert.equal(CSS.highlights.size,1)
 partial(1,'尾字',2)
 assert.equal(node.data,'左'+raw+'右')
 assert.deepEqual(writes.at(-1),[7,7])
 draft.detach()
 attach()
 assert.equal(writes.length,2)
 r.finish()
 assert.equal(CSS.highlights.size,0)
})
test('临时转写整轮修订为空再中断时恢复原选区，迟到结果无效',async t=>{
 for(const away of [false,true])for(const text of ['','  ']){
  const {draft,r,attach,partial,node,selection,writes,releases,editor,chip}=background(t)
  partial(0,'改口😀',1)
  if(away)draft.detach()
  partial(0,text,2)
  r.interrupt('error.micDisconnected')
  partial(0,'迟到',3)
  r.accept({type:'commit',rev:4,text:'迟到',reason:'polished'})
  if(away)attach()
  await Promise.resolve()
  assert.equal(node.data,'左旧右')
  assert.equal(editor.childNodes[0].childNodes[0],chip)
  assert.deepEqual(selection.at(-1),[node,1,node,2])
  assert.equal(writes.length,away?2:3)
  assert.equal(releases.length,1)
  assert.equal(releases[0].message,'error.micDisconnected')
  assert.equal(CSS.highlights.size,0)
 }
})
test('中断时按所有片段保留有效转写，整轮为空也不能回滚同文新版本',async t=>{
 for(const away of [false,true])for(const conflict of [false,true]){
  const {draft,r,attach,partial,node,edit,writes,selection}=background(t)
  partial(0,'临时',1)
  if(away)draft.detach()
  if(!conflict)partial(1,'保留',2)
  partial(0,'',3)
  if(conflict)edit()
  const before=writes.length,shown=node.data
  r.interrupt()
  if(away&&conflict)assert.throws(attach,/draftChanged/)
  else if(away)attach()
  await Promise.resolve()
  if(conflict)assert.equal(writes.length,before)
  assert.equal(node.data,conflict?shown:'左保留右')
  assert.equal(selection.length,0)
 }
})
test('后台收尾超时、断麦保留已收到的文字，空录不替换选区',async t=>{
  for(const mode of ['timeout','device','empty']){
   const {draft,r,attach,partial,node,releases,selection,writes}=background(t)
   draft.detach()
   if(mode!=='empty')partial(0,raw,1)
   if(mode==='timeout'){
    let expire
    const timer=t.mock.method(globalThis,'setTimeout',fn=>{expire=fn})
    r.stopRecording(15000)
    timer.mock.restore()
    expire()
   }else if(mode==='device')r.interrupt('error.micDisconnected')
   else{r.stopRecording(15000);r.accept({type:'done'})}
  assert.equal(draft.transcript,mode==='empty'?'':raw)
   partial(0,'过期',3)
   attach()
   await Promise.resolve()
   assert.equal(node.data,mode==='empty'?'左旧右':'左'+raw+'右')
  assert.equal(writes.length,mode==='empty'?0:1)
   const expectedNotice=mode==='empty'?'notice.noSpeech'
    :{key:'notice.kept',reason:mode==='timeout'?'error.finishTimeout':'error.micDisconnected'}
   assert.deepEqual(releases.at(-1).message,expectedNotice)
   if(mode==='empty')assert.deepEqual(selection.at(-1),[node,1,node,2])
   else assert.equal(selection.length,0)
  }
})
test('首批或修订拒写时保留最新修订，写入长度只随成功写回更新',t=>{
 const f=fixture(t)
 const insert=f.actions.insertText
 let reject=false
 f.actions.insertText=(text,span)=>reject?false:insert(text,span)
 const draft=f.open()
 reject=true
 assert.throws(()=>draft.updatePartial({segment:0,text:'首批'}),/error\.write/)
 assert.equal(f.node.data,'左旧右')
 assert.equal(draft.transcript,'首批')
 assert.equal(draft.hasText,true)
 assert.equal(f.writes.length,0)
 reject=false
 draft.updatePartial({segment:0,text:'首批修订'})
 assert.equal(f.node.data,'左首批修订右')
 assert.equal(draft.transcript,'首批修订')
 assert.deepEqual(f.writes,[[2,3]])
 assert.equal([...CSS.highlights.values()][0][0].b,1+'首批修订'.length)
 reject=true
 assert.throws(()=>draft.updatePartial({segment:0,text:'首批修订更'}),/error\.write/)
 assert.equal(f.node.data,'左首批修订右')
 assert.equal(draft.transcript,'首批修订更')
 assert.equal([...CSS.highlights.values()][0][0].b,1+'首批修订'.length)
 assert.equal(f.writes.length,1)
 reject=false
 draft.updatePartial({segment:0,text:'首批修订更新'})
 assert.equal(f.node.data,'左首批修订更新右')
 assert.equal(draft.transcript,'首批修订更新')
 assert.equal([...CSS.highlights.values()][0][0].b,1+'首批修订更新'.length)
 reject=true
 assert.throws(()=>draft.updatePartial({segment:1,text:'尾字'}),/error\.write/)
 assert.equal(f.node.data,'左首批修订更新右')
 assert.equal(draft.transcript,'首批修订更新尾字')
 reject=false
 draft.updatePartial({segment:1,text:'尾字!'})
 assert.equal(f.node.data,'左首批修订更新尾字!右')
 assert.equal(draft.transcript,'首批修订更新尾字!')
 assert.deepEqual(f.writes.at(-1),[8,8])
 assert.equal([...CSS.highlights.values()][0][0].b,1+'首批修订更新尾字!'.length)
})
test('草稿版本、身份或内容不符时禁止回填，保留本轮转写',t=>{
  for(const [expected,change] of [['左旧右',f=>f.edit()],['左手改右',f=>f.node.data='左手改右'],['左旧右',f=>f.actions={...f.actions}]]){
   const f=background(t)
   f.draft.detach()
   f.partial(0,raw,1)
  f.r.stopRecording(15000)
  f.r.accept({type:'polishing',raw})
  f.r.accept({type:'commit',rev:2,text:'整理稿',reason:'polished'})
   change(f)
   assert.throws(()=>f.draft.attach(f.editor,f.actions,()=>true),/draftChanged/)
   assert.equal(f.draft.transcript,raw)
   assert.equal(f.node.data,expected)
   assert.equal(f.writes.length,0)
   assert.equal(CSS.highlights.size,0)
   assert.equal(f.draft.detached,true)
  }
})
test('后台取消后返回只恢复原选区一次，迟到结果与空录不写草稿',async t=>{
 const {draft,r,node,partial,attach,selection,writes,releases}=background(t)
 partial(0,raw,1)
 assert.equal(node.data,'左'+raw+'右')
 draft.detach()
 r.finish(true)
 assert.equal(node.data,'左'+raw+'右')
 assert.equal(writes.length,1)
 attach()
 await Promise.resolve()
 assert.equal(node.data,'左旧右')
 assert.equal(writes.length,2)
 assert.deepEqual(selection.at(-1),[node,1,node,2])
 assert.equal(selection.length,1)
 assert.equal(releases.at(-1).message,'')
 draft.updatePartial({segment:0,text:'迟到'})
 r.accept({type:'partial',rev:99,text:'迟到'})
 assert.equal(node.data,'左旧右')
 assert.equal(writes.length,2)
 const again=background(t)
 again.draft.detach()
 again.r.stopRecording(15000)
 again.r.accept({type:'done'})
 again.attach()
 await Promise.resolve()
 assert.equal(again.node.data,'左旧右')
 assert.deepEqual(again.selection.at(-1),[again.node,1,again.node,2])
 assert.equal(again.releases.at(-1).message,'notice.noSpeech')
})
test('删除会话清理待回填结果，并终止录音与待回填状态',()=>{
 const waiting=new Map()
 let published=0,released=0
 const finished=[]
 assert.equal(forgetSession('a',{waiting,getActive:()=>null,finish:r=>finished.push(r),publish:()=>published++}),false)
 assert.equal(published,0)
 assert.equal(finished.length,0)
 waiting.set('c',{hold:{release(){released++}}})
 assert.equal(forgetSession('c',{waiting,getActive:()=>null,finish:r=>finished.push(r),publish:()=>published++}),true)
 assert.ok(!waiting.has('c'))
 assert.equal(released,1)
 assert.equal(published,1)
 const active={sessionId:'d'}
 assert.equal(forgetSession('d',{waiting,getActive:()=>active,finish:r=>finished.push(r),publish:()=>published++}),false)
 assert.deepEqual(finished,[active])
 assert.equal(published,1)
})

test('并排会话中 Esc 只处理本输入卡，不误消费另一会话的按钮与编辑器',async()=>{
 const {transformSync}=await import('esbuild')
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const source=readFileSync(new URL('../client/controls.ts',import.meta.url),'utf8')
 const code=transformSync(source,{loader:'ts',format:'cjs'}).code
 const module={}
 const capture=[],bubble=[]
 const window={
  addEventListener(type,fn,options){
   if(type==='keydown'&&fn)(options?.capture?capture:bubble).push({fn,signal:options?.signal})
  },
  removeEventListener(){},
  dispatch(target){
   const e={key:'Escape',isComposing:false,keyCode:27,defaultPrevented:false,cancelBubble:false,target,
    preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.cancelBubble=true}}
   for(const listener of [...capture])if(!listener.signal?.aborted)listener.fn(e)
   if(!e.cancelBubble)for(const listener of [...bubble])if(!listener.signal?.aborted)listener.fn(e)
   return e
  },
 }
 runInNewContext(code,{module,window,document:{querySelectorAll:()=>[]},
  require:()=>({createElement:()=>({}),useLayoutEffect(){},useState:()=>[null,()=>{}],useRef:()=>({current:null}),createPortal:x=>x}),
 })
 const listenEscape=module.exports.listenEscape
 const targetFor=(card,role=false)=>({closest(selector){
  if(selector==='[data-composer-card]')return card
  if(selector.includes('[role='))return role?{}:null
  return null
 }})
 const cardB={}
 const targetB=targetFor(cardB)
 const buttonB=targetFor(cardB)
 const cardA={querySelector:selector=>selector==='[contenteditable=true]'?editorA:null,querySelectorAll:()=>[]}
 let targetA
 const editorA={contains:node=>node===targetA}
 targetA=targetFor(cardA)
 let dismissed=0
 const ctrl=new AbortController()
 listenEscape(ctrl.signal,cardA,()=>dismissed++)
 const ignoredButton=window.dispatch(buttonB)
 assert.equal(dismissed,0)
 assert.equal(ignoredButton.defaultPrevented,false)
 assert.equal(ignoredButton.cancelBubble,false)
 const ignoredEditor=window.dispatch(targetB)
 assert.equal(dismissed,0)
 assert.equal(ignoredEditor.defaultPrevented,false)
 assert.equal(ignoredEditor.cancelBubble,false)
 const menu=targetFor(cardA,true)
 const ignoredMenu=window.dispatch(menu)
 assert.equal(dismissed,0)
 assert.equal(ignoredMenu.defaultPrevented,false)
 const own=window.dispatch(targetA)
 assert.equal(dismissed,1)
 assert.equal(own.defaultPrevented,true)
 assert.equal(own.cancelBubble,true)
 ctrl.abort()
})
