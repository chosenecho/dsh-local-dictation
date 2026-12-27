import test from 'node:test'
import assert from 'node:assert/strict'
import {makeDraft,cancelDictation,undoTranscript} from '../client/draft.ts'
import {Session} from '../client/session.mjs'
import {approvalKey,approved,remember} from '../client/approval.mjs'
import {capture} from '../client/capture.ts'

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
 const editor={isConnected:true,isContentEditable:true,childNodes:[{hasAttribute:()=>false,childNodes:[chip,node]}],contains:el=>el===editor}
 const selection=[]
 stub(t,'document',{activeElement:editor,head:{append(){}},createElement:()=>({remove(){}})})
 stub(t,'CSS',{highlights:new Map()})
 stub(t,'Highlight',class extends Array{})
 stub(t,'window',{Highlight,getSelection:()=>({setBaseAndExtent:(...args)=>selection.push(args)})})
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
 return {editor,node,open,chip,selection,writes,edit(){rev++},switch(){owner=false}}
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
  f=>f.editor.isConnected=false,f=>f.node.data='左手改右']){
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
 assert.throws(()=>f.open({start:0,end:1,draftRev:0}),/selection/)
 f.node.data='左\n右'
 assert.throws(()=>f.open(),/selection/)
 assert.equal(f.writes.length,0)
})
test('准备、录音、收尾和整理时仅本轮消息编辑器和听写控件可用 Esc 撤回',t=>{
 for(const phase of ['starting','listening','draining','polishing']){
  const f=fixture(t),r=new Session(()=>{},()=>{})
  t.after(()=>r.finish())
  r.draft=f.open()
  r.stream={send(){},dispose(){}}
  if(phase!=='starting'){
   r.listening(()=>{})
   r.accept({type:'partial',rev:1,segment:0,text:raw})
  }
  if(phase==='draining'||phase==='polishing')r.stopRecording(15000)
  if(phase==='polishing')r.accept({type:'polishing',raw})
  const mic={closest:()=>null},action={contains:el=>el===mic}
  const editor=f.editor
  editor.closest=()=>null
  let handled=0
  function esc(target,extra={}){
   document.activeElement=target
   cancelDictation({key:'Escape',target,preventDefault(){handled++},stopImmediatePropagation(){handled++},...extra},editor,action,r)
  }
  esc({type:'search',closest:()=>null})
  esc({isContentEditable:true,closest:()=>null})
  for(const role of ['dialog','menu','listbox']){
   editor.closest=selector=>selector.includes('[role='+role+']')?{}:null
   esc(editor)
  }
  editor.closest=()=>null
  for(const extra of [{isComposing:true},{keyCode:229},{defaultPrevented:true}])esc(editor,extra)
  assert.equal(handled,0,phase)
  assert.equal(r.signal.aborted,false,phase)
  assert.equal(f.node.data,phase==='starting'?'左旧右':'左'+raw+'右',phase)
  esc(phase==='starting'?mic:editor)
  assert.equal(handled,2,phase)
  assert.ok(r.signal.aborted,phase)
  assert.equal(f.node.data,'左旧右',phase)
 }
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
test('取消麦克风权限等待后，迟到的音轨立即停止',async t=>{
 const wait=Promise.withResolvers(),asked=Promise.withResolvers()
 let stopped=0,closed=0
 stub(t,'AudioContext',class{audioWorklet={addModule:async()=>{}};async close(){closed++}})
 stub(t,'navigator',{mediaDevices:{getUserMedia(){asked.resolve();return wait.promise}}})
 const ctrl=new AbortController()
 let waiting=false
 const pending=capture(ctrl.signal,assert.fail,assert.fail,{},()=>{waiting=true})
 assert.equal(waiting,false)
 await asked.promise
 assert.equal(waiting,true)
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
  ResizeObserver:class{constructor(fn){this.observe=()=>fn([{contentRect:{width:440}}])}},
  setTimeout(fn,ms){timeout={fn,at:now+ms};return timeout},
  clearTimeout(id){if(id===timeout)timeout=null}
 })
 const anchor={current:{closest(){return {}}}}
 const onActiveChange=v=>expanded=v
 let stage,mic,meter,announcement
 function render(status,restore=null){
  cursor=0
  if(timeout&&now>=timeout.at){timeout.fn();timeout=null}
  const view=module.exports.Controls({status,t:(k,args)=>k==='hint.shortcut'?args.action+' '+args.key:k,anchor,restore,onActiveChange})
  assert.equal(view.props['aria-busy'],['starting','waiting','listening','draining','polishing'].includes(status))
  stage=view.children.find(c=>c?.props?.className==='ds-stage')?.children[0]
  mic=view.children.find(c=>c?.props?.id==='dictation').props
  meter=view.children.some(c=>c?.type?.name==='Meter')
  announcement=view.children.find(c=>c?.type?.name==='PhaseStatus').children[0]
  return view.children.filter(c=>c?.type==='button').map(c=>c.children[0])
 }
 render('idle')
 render('starting')
 assert.ok(expanded)
 now=220
 render('starting')
 assert.equal(stage,'status.loading')
 assert.match(mic['aria-description'],/action\.cancelSetup.*Enter.*Esc/)
 render('waiting')
 assert.equal(stage,'status.waiting')
 assert.equal(announcement,'status.waiting')
 assert.equal(meter,false)
 assert.equal(mic['aria-label'],'action.cancelSetup')
 assert.match(mic['aria-description'],/status\.waiting.*action\.cancelSetup.*Enter.*Esc/)
 assert.equal(mic.disabled,false)
 assert.ok(expanded)
 render('listening')
 assert.equal(meter,true)
 assert.equal(announcement,'a11y.live')
 assert.equal(mic['aria-label'],'action.stop')
 render('draining')
 assert.equal(meter,false)
 assert.equal(stage,'status.finishingShort')
 assert.equal(mic['aria-label'],'status.finishing')
 assert.equal(mic.disabled,true)
 now=3100
 assert.ok(!render('draining').includes('action.original'))
 render('polishing')
 assert.equal(stage,'status.editingShort')
 assert.equal(mic['aria-label'],'status.editing')
 now+=1999
 assert.ok(!render('polishing').includes('action.original'))
 now++
 assert.ok(render('polishing').includes('action.original'))
 assert.ok(render('idle',()=>{}).includes('action.restore'))
 assert.equal(expanded,false)
 render('download')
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

test('整理失败后完整原文可手改，过期结果不再写入或恢复',t=>{
 const f=fixture(t)
 let message,recovery
 const r=new Session(()=>{},(msg,_,entry)=>{message=msg;recovery=entry})
 r.draft=f.open()
 r.stream={send(){},dispose(){}}
 r.listening(()=>{})
 r.accept({type:'partial',segment:0,text:'改口',rev:1})
 r.stopRecording(15000)
 r.accept({type:'polishing',raw})
 r.accept({type:'commit',rev:2,text:raw,reason:'fallback'})
 assert.equal(message,'notice.original')
 assert.equal(f.node.data,'左'+raw+'右')
 assert.equal(CSS.highlights.size,0)
 assert.equal(recovery,undefined)
 f.node.data='左手改右'
 f.edit()
 r.accept({type:'commit',rev:3,text:'迟到',reason:'polished'})
 assert.equal(f.node.data,'左手改右')
})
