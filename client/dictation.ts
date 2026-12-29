import {dictionaries,aliases} from './locales'
import {DictationError,handleFailure} from './errors.mjs'
import {Session} from './session.mjs'
import {audioSender} from './audio-sender.mjs'
import {Controls,installStyle,listenEscape} from './controls'
const desktop=location.protocol==='dsh-app:' && location.host==='app'
import {approvalKey,approved,remember} from './approval.mjs'
function local(signal,action='check',sessionId){
 const query=sessionId?'?sessionId='+encodeURIComponent(sessionId):''
 return fetch('/dictation/local'+query,{method:'POST',signal,redirect:'error',headers:{'X-Dictation-Client':desktop?'desktop':'web','X-Dictation-Model':action}})
}
import {createElement as h,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {id,remote,protocol,stopBudget} from '../contract'
import {makeDraft,undoTranscript} from './draft'
import {capture} from './capture'

function recent(chat){
 const nodes=Array.from(chat?.nodes?.values?.()??[]).reverse()
 let answer=''
 for(const {kind,data,visibility} of nodes){
  if(visibility==='hidden'||!data)continue
  if(!answer&&kind==='assistant-step'&&data.status==='settled')
    answer=(data.blocks??[]).filter(b=>b.kind==='text').map(b=>b.text).join('').slice(-300)
  if(kind==='user'){
    const user=(data.content??[]).filter(b=>b.type==='text').map(b=>b.text).join('').slice(-299)
    return user+'\n'+answer
  }
 }
 return answer
}
export const inject=['remote','slots','shortcuts','locale']
export async function apply(ctx){
 installStyle(ctx)
 ctx.effect(()=>ctx.locale.register(id,dictionaries))
 const label=ctx.locale.bind(id)
 const dispose=await ctx.remote.$mount(remote)
 ctx.on('dispose',dispose)
 await ctx.inject(['remote:dictation','slots','shortcuts','modelDirectories'],ctx=>{
  const name='conversation.input.activity'
  const buttons=new Set()
  let active=null,held=false
  const key=e=>{
   if(e.key==='Enter'&&held&&e.repeat){e.preventDefault();e.stopImmediatePropagation()}
  }
  const release=e=>{if(e.type==='blur'||e.key==='Enter')held=false}
  window.addEventListener('keydown',key,true)
  window.addEventListener('keyup',release,true)
  window.addEventListener('blur',release)
  ctx.on('dispose',()=>{
   window.removeEventListener('keydown',key,true)
   window.removeEventListener('keyup',release,true)
   window.removeEventListener('blur',release)
  })
  function Button({t,sessionId,inputActions,locked,onActiveChange,useInput,useConversation}){
   const [status,set]=useState('idle')
   const [error,notice]=useState('')
   const ref=useRef(null),current=useRef(null)
   const [entry,recover]=useState(null)
   const owner=useRef(null),trigger=useRef(null)
   const [mode,setMode]=useState('')
   const [setup,prepare]=useState(null)
   const catalog=ctx.shortcuts.catalog
   const shortcut=useSyncExternalStore(fn=>catalog.subscribe(fn),()=>catalog.getSnapshot()).find(c=>c.id==='dictation.toggle')?.keys.join('')
   const directory=ctx.modelDirectories.directoryFor(sessionId)
   const snapshot=()=>directory.store.getSnapshot()

   const chat=useConversation?.(s=>s.views.get('chat'))
   const phase=useInput(s=>s.phase)
   const revision=useInput(s=>s.draftRev)
   const attachments=useInput(s=>s.attachmentIds)
   function releaseOwner(){
    owner.current?.pending?.controller.abort()
    owner.current=null
   }
   useLayoutEffect(()=>{
    const button=ref.current
    buttons.add(button);recover(null)
    set('idle');notice('');setMode('');prepare(null)
    return ()=>{releaseOwner();buttons.delete(button);current.current?.finish(false,'',true)}
   },[sessionId])
   useLayoutEffect(()=>{
    if(locked||phase!=='plain'||(owner.current&&owner.current.attachments!==attachments)){
     releaseOwner()
     current.current?.finish(false)
     recover(null);prepare(null)
    }else{
     if(owner.current?.pending&&owner.current.pending.revision!==revision)releaseOwner()
     const r=current.current
     if(r?.draft&&!r.draft.valid())r.finish(false,'notice.manual')
     if(entry&&!entry.valid())recover(null)
    }
   },[locked,phase,revision,attachments,entry])
   useLayoutEffect(()=>{
    if(!entry)return
    const ctrl=new AbortController()
    const clear=()=>recover(null)
    const options={capture:true,signal:ctrl.signal}
    window.addEventListener('keydown',e=>{if(undoTranscript(e,entry))clear()},options)
    for(const type of ['beforeinput','compositionstart','paste','drop','cut'])
     entry.editor.addEventListener(type,clear,options)
    window.addEventListener('pagehide',clear,options)
    return ()=>ctrl.abort()
   },[entry])
   function restore(){
    if(entry?.restore())entry.editor.focus({preventScroll:true})
    recover(null)
   }
   function returnFocus(){
    if(document.activeElement?.closest('.ds-popup')||document.activeElement===ref.current)
     (trigger.current?.isConnected?trigger.current:ref.current)?.focus({preventScroll:true})
   }
   useLayoutEffect(()=>{
    if(!error)return
    const id=setTimeout(()=>notice(''),3000)
    return ()=>clearTimeout(id)
   },[error])
   function dismiss(){
    if(status==='download')current.current?.finish(false,'notice.canceled')
    prepare(null)
    returnFocus()
   }
   function confirm(){
    if(locked||phase!=='plain'||active)return
    prepare(null)
    if(setup.kind==='consent'){
     const persisted=remember(setup.destination)
     returnFocus()
     return toggle(setup.span,!persisted)
    }
    return download(setup.destination)
   }
   async function download(destination){
    if(active||current.current)return
    const ctrl=new AbortController(),signal=ctrl.signal
    function finish(_undo=false,msg='',unmount=false){
     if(signal.aborted)return
     ctrl.abort()
     active=current.current=null
     if(!unmount){set('idle');prepare(null);notice(msg);returnFocus()}
    }
    active=current.current={finish}
    set('download');notice('');prepare({kind:'download'})
    try{
     const res=await local(signal,'download')
     if(!res.ok)throw Error()
     let buffer=''
     for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
      buffer+=chunk
      const lines=buffer.split('\n')
      buffer=lines.pop()
      for(const line of lines){
       const data=JSON.parse(line)
       if(data.failed)throw Error()
       if(signal.aborted)return
       if(data.done){
        return finish(false,destination&&!remember(destination)?'notice.readyTemporary':'notice.ready')
       }
       prepare({kind:'download',left:data.left,total:data.total})
      }
     }
     throw Error()
    }catch{finish(false,'error.download')}
   }
   async function toggle(span=null,temporary=false){
    if(current.current)return current.current.stopRecording?.(stopBudget)
    if(locked||phase!=='plain')return
    if(active)return notice('error.otherWindow')
    releaseOwner()
    const card=ref.current.closest('[data-composer-card]')
    const editor=card?.querySelector('[contenteditable=true]')
    if(editor&&document.activeElement===document.body)editor.focus({preventScroll:true})
    recover(null)
    const token=owner.current={attachments}
    const owns=()=>owner.current===token&&ref.current?.closest('[data-composer-card]')===card&&card?.contains(editor)
    trigger.current=document.activeElement===editor?editor:ref.current
    const r=new Session(set,(message,unmount,recovery)=>{
     if(current.current!==r)return
     active=current.current=null
     if(!unmount){
      if(ref.current?.closest('.ds-voice')?.contains(document.activeElement))editor?.focus({preventScroll:true})
      set('idle');notice(message);setMode('')
      recover(recovery??null)
     }
    })
    const signal=r.signal
    active=current.current=r
    notice(temporary?'notice.temporary':'');prepare(null);set('starting')
    let issue='error.editor'
    try{
     if(!desktop&&location.hostname!=='127.0.0.1')throw new DictationError('error.localOnly')
     if(!editor)throw new DictationError('error.editor')
     const insertion=span??inputActions.captureInsertion()
     const draft=r.draft=makeDraft(editor,inputActions,insertion,owns,pending=>{token.pending=pending})
     const listen=(target,event,fn)=>target.addEventListener(event,fn,{capture:true,signal})
     listen(window,'pagehide',()=>r.finish())
     listen(document,'visibilitychange',()=>{if(document.hidden)r.finish()})
     const action=ref.current.closest('.ds-voice')
     // DSH puts the primary send button after the activity slot. Model controls
     // can also carry aria-busy, so only guard the adjacent primary action.
     const sendButton=()=>Array.from(card.querySelectorAll('button[aria-busy]')).find(
       button=>action.compareDocumentPosition(button)&Node.DOCUMENT_POSITION_FOLLOWING)
     let primary
     function protect(){
      const next=sendButton()
      if(primary===next)return
      primary?.removeAttribute('data-dictation-blocked')
      primary=next
      primary?.setAttribute('data-dictation-blocked','')
     }
     const observer=new MutationObserver(protect)
     const toolbar=action.closest('[data-slot]')?.parentElement?.parentElement??card
     observer.observe(toolbar,{childList:true,subtree:true})
     protect()
     signal.addEventListener('abort',()=>{
      observer.disconnect()
      primary?.removeAttribute('data-dictation-blocked')
     },{once:true})
     listenEscape(signal,card,()=>r.finish(true))
     listen(window,'keydown',e=>{
      if(e.isComposing||e.keyCode===229)return
      if(e.key!=='Enter'||!card.contains(e.target))return
      if(e.target.closest('button')&&e.target.closest('button')!==sendButton()){
       if(action.contains(e.target))held=true
       return
      }
      e.preventDefault();e.stopImmediatePropagation();held=true
      if(r.stop&&!e.repeat)r.stopRecording(stopBudget)
     })
     listen(window,'click',e=>{
      if(sendButton()?.contains(e.target)){e.preventDefault();e.stopImmediatePropagation()}
     })
     for(const type of ['beforeinput','compositionstart','paste','drop','cut'])listen(editor,type,()=>r.finish())
     issue='error.start'
     if(snapshot().status==='idle')void directory.load().catch(()=>{})
     const res=await local(signal,'check',sessionId)
     signal.throwIfAborted()
     if(res.status===409)throw new DictationError('error.busy')
     if(!res.ok&&res.status!==428)throw new DictationError('error.start')
     const ticket=await res.text()
     signal.throwIfAborted()
     // A missing speech model returns a byte count, never a stream ticket.
     if(res.status===428){
      let destination=null,model=null
      try{
       const raw=res.headers.get('X-Dictation-Route')
       const route=raw?JSON.parse(decodeURIComponent(raw)):null
       if(typeof route?.provider==='string'&&route.provider&&typeof route.model==='string'&&route.model){
        const key=approvalKey(route.provider,route.model)
        destination=approved(key)?null:key
        model=route.provider+' / '+route.model
       }
      }catch{}
      r.finish()
      prepare({kind:'install',mb:Math.ceil(Number(ticket)/1e6),resume:res.headers.get('X-Dictation-Resume')==='1',destination,model})
      return
     }
     if(!draft.valid())throw new DictationError('error.draftChanged')
     if(document.activeElement===ref.current)editor.focus({preventScroll:true})
     const context=(draft.nearby+'\n'+recent(chat)).slice(0,800)
     let conversationModel=null
     setMode('')
     // The Host monitors the recipient. Only a settled conversation change
     // interrupts capture, never a pending selection or an effort-only edit.
     function checkPrimary(){
      if(signal.aborted||!conversationModel)return
      const view=snapshot()
      if(view.status==='ready'&&!view.pending&&view.current&&
         (view.current.provider!==conversationModel.provider||view.current.model!==conversationModel.model))
       r.finish(false,'error.modelChanged')
     }
     const off=directory.store.subscribe(checkPrimary)
     signal.addEventListener('abort',off,{once:true})
     const stream=r.stream=ctx.remote.dictation.listen(sessionId,ticket,signal)
     let sender
     for await(const e of stream){
      if(signal.aborted)return
      if(e.type==='ready'){
       if(e.protocol!==protocol)throw new DictationError('error.version')
       if(!draft.valid())throw new DictationError('error.draftChanged')
       conversationModel=e.primary
       const route=e.route
       checkPrimary()
       if(signal.aborted)return
       const key=route?approvalKey(route.provider,route.model):null
       if(key&&!approved(key)){
        r.finish()
        prepare({kind:'consent',destination:key,model:route.provider+' / '+route.model,span:insertion})
        return
       }
       if(!route)setMode('mode.unavailable')
       stream.send({provider:route?.provider??'',model:route?.model??'',context:route?context:''})
       if(signal.aborted)return
       const audio={send:frame=>stream.send(frame),end:()=>stream.send({audioEnd:true})}
       sender=audioSender(audio,e.window,signal,()=>r.interrupt('error.lag'))
       issue='error.micUnavailable'
       r.listening(await capture(signal,sender.push,msg=>r.interrupt(msg),r.meter))
       issue='error.interrupted'
      }else if(e.type==='unavailable')setMode('mode.unavailable')
      else if(e.type==='ack')sender.acknowledge(e.seq)
      else if(e.type==='error')throw new DictationError(r.stop?'error.interrupted':'error.load')
      else{
       r.accept(e)
       if(e.type==='partial')await new Promise(resolve=>setTimeout(resolve,0))
      }
     }
     r.interrupt()
    }catch(e){
     if(signal.aborted)return
     handleFailure(r,e,issue)
    }
   }
   return h(Controls,{t,anchor:ref,status,error,toggle:()=>toggle(),dismiss,confirm,setup,onActiveChange,
     meter:current.current?.meter,mode,restore:entry?restore:null,original:()=>current.current?.useOriginal(),locked:locked||phase!=='plain',shortcut})
  }
  ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,priority:-10,locale:id},Button)))
  ctx.effect(()=>ctx.shortcuts.register({id:'dictation.toggle',aliases,label:()=>label('shortcut.toggle'),regions:['editable','page'],modals:[],
    defaults:{'web:windows':{code:'KeyM',modifiers:['primary','shift']},'desktop:windows':{code:'KeyM',modifiers:['primary']}},
    resolve:()=>{
     const button=[...buttons].find(b=>b.closest('[data-composer-card]')?.contains(document.activeElement))
     if(button&&!button.disabled)return {status:'handled',run:()=>button.click()}
     return {status:'pass'}
    }}))
 })
}
