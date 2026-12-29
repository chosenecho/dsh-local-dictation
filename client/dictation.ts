import {dictionaries,aliases} from './locales'
import {DictationError,handleFailure} from './errors.mjs'
import {Session} from './session.mjs'
import {forgetSession} from './background.mjs'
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
 await ctx.inject(['remote:dictation','slots','shortcuts','modelDirectories','sessions'],ctx=>{
  const name='conversation.input.activity'
  const buttons=new Set()
  let active=null,held=false
  const waiting=new Map(),copies=new Map(),listeners=new Set()
  let version=0
  const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)}
  const publish=()=>{version++;for(const fn of listeners)fn()}
  const forget=sid=>forgetSession(sid,{copies,waiting,getActive:()=>active,finish:r=>r.finish(false,'',true),publish})
  const offRemoved=ctx.remote.$on('api-session/removed',forget)
  function shutdown(){
   active?.finish(false,'',true)
   for(const task of waiting.values())task.hold.release()
   waiting.clear();copies.clear()
  }
  window.addEventListener('pagehide',shutdown,true)
  // Keep the session's input identity through navigation, without keeping its
  // history connection open. Removal events release the rest of its state.
  function retain(sid){
   const ref=ctx.sessions.retain(ctx.sessions.subagentAddress(sid)??sid,{source:id,connection:false})
   const session=ref.binding.session
   let off=()=>{},released=false
   const release=()=>{
    if(released)return
    released=true
    off();ref.release()
   }
   off=session.subscribe(()=>{
    if(!session.getSnapshot().removed)return
    forget(sid)
    release()
   })
   if(released)off()
   return {release}
  }
  function recording(sessionId,attachments){
   const r=new Session(status=>{
    r.status=status
    publish()
   },(message,unmount,recovery)=>{
    if(active!==r)return
    active=null
    r.controls?.abort()
    if(!unmount&&r.draft?.detached){
     waiting.set(sessionId,{draft:r.draft,attachments,hold:r.hold,message})
    }else{
     r.hold?.release()
     r.done?.(message,recovery,unmount)
    }
    publish()
   })
   r.sessionId=sessionId
   r.status='starting'
   r.attachments=attachments
   return r
  }
  async function run(r,directory,ticket,context,prepare,insertion){
   const {signal,sessionId}=r
   const explicitSelection=()=>ctx.sessions.binding(sessionId)?.session.projections.faceOf('modelSelection').getSnapshot()?.next??null
   let conversationModel=null
   let issue='error.start'
   try{
    r.mode=''
    // The Host monitors the cleanup recipient. Only an explicit, settled main
    // model change interrupts capture; global default drift on a blank Session does not.
    function checkPrimary(){
     if(signal.aborted||!conversationModel)return
     const chosen=explicitSelection()
     if(chosen&&(chosen.provider!==conversationModel.provider||chosen.model!==conversationModel.model))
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
      if(!r.draft?.valid())throw new DictationError('error.draftChanged')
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
      if(!route){r.mode='mode.unavailable';publish()}
      stream.send({provider:route?.provider??'',model:route?.model??'',context:route?context:''})
      if(signal.aborted)return
      const audio={send:frame=>stream.send(frame),end:()=>stream.send({audioEnd:true})}
      sender=audioSender(audio,e.window,signal,()=>r.interrupt('error.lag'))
      issue='error.micUnavailable'
      r.listening(await capture(signal,sender.push,msg=>r.interrupt(msg),r.meter))
      issue='error.interrupted'
     }else if(e.type==='unavailable'){
      r.mode='mode.unavailable';publish()
     }else if(e.type==='ack')sender.acknowledge(e.seq)
     else if(e.type==='error')throw new DictationError(r.stop?'error.interrupted':'error.load')
     else r.accept(e)
    }
    r.interrupt()
   }catch(e){if(!signal.aborted)handleFailure(r,e,issue)}
  }
  const key=e=>{
   if(e.key==='Enter'&&held&&e.repeat){e.preventDefault();e.stopImmediatePropagation()}
  }
  const release=e=>{if(e.type==='blur'||e.key==='Enter')held=false}
  window.addEventListener('keydown',key,true)
  window.addEventListener('keyup',release,true)
  window.addEventListener('blur',release)
  ctx.on('dispose',()=>{
   offRemoved?.()
   window.removeEventListener('pagehide',shutdown,true)
   shutdown()
   window.removeEventListener('keydown',key,true)
   window.removeEventListener('keyup',release,true)
   window.removeEventListener('blur',release)
  })
  function keepCopy(sessionId,draft){
   const text=draft?.transcript
   if(!text)return
   copies.set(sessionId,text)
   publish()
  }
  function BackgroundGuard({useInput,restorePending,controls,pending,locked,entry,recover,owner,releaseOwner}){
   const phase=useInput(s=>s.phase)
   const revision=useInput(s=>s.draftRev)
   const attachments=useInput(s=>s.attachmentIds)
   useLayoutEffect(()=>{
    if(!pending)return
    const mount=new AbortController()
    queueMicrotask(()=>{if(!mount.signal.aborted)restorePending(attachments,phase)})
    return ()=>mount.abort()
   },[])
   useLayoutEffect(()=>{
    if(locked||phase!=='plain'||(owner.current&&owner.current.attachments!==attachments)){
     releaseOwner()
     if(entry)recover(null)
    }else{
     if(owner.current?.pending&&owner.current.pending.revision!==revision)releaseOwner()
     if(entry&&!entry.valid())recover(null)
    }
   },[locked,phase,revision,attachments,entry])
   return h(Controls,controls)
  }
  function BackgroundView({guarded,pending,controls,restorePending,useInput,locked,entry,recover,owner,releaseOwner}){
   return guarded
    ? h(BackgroundGuard,{useInput,restorePending,controls,pending,locked,entry,recover,owner,releaseOwner})
    : h(Controls,controls)
  }
  function Button({t,sessionId,inputActions,locked,onActiveChange,useInput,useConversation}){
   useSyncExternalStore(subscribe,()=>version)
   const [localStatus,set]=useState('idle')
   const [error,notice]=useState('')
   const [entry,recover]=useState(null)
   const [setup,prepare]=useState(null)
   const ref=useRef(null),current=useRef(null),owner=useRef(null),trigger=useRef(null)
   const catalog=ctx.shortcuts.catalog
   const shortcut=useSyncExternalStore(fn=>catalog.subscribe(fn),()=>catalog.getSnapshot()).find(c=>c.id==='dictation.toggle')?.keys.join('')
   const task=active?.status?active:null
   const other=!!(task&&task.sessionId!==sessionId)
   const background=other&&!!task.stop
   const status=task&&(!other||background)?task.status:localStatus
   const pending=background&&waiting.has(sessionId)
   const guarded=background&&(pending||!!entry)
   function releaseOwner(){
    owner.current?.pending?.controller.abort()
    owner.current=null
   }
   function restorePending(attachments,phase){
    const pending=waiting.get(sessionId)
    if(!pending)return
    const card=ref.current?.closest('[data-composer-card]')
    const editor=card?.querySelector('[contenteditable=true]')
    const token=owner.current={attachments}
    const owns=()=>owner.current===token&&ref.current?.closest('[data-composer-card]')===card&&card?.contains(editor)
    waiting.delete(sessionId)
    try{
     if(locked||phase!=='plain'||attachments!==pending.attachments)throw new DictationError('error.draftChanged')
     const restored=pending.draft.attach(editor,inputActions,owns,value=>{token.pending=value})
     recover(restored??null)
     notice(pending.message)
    }catch{
     keepCopy(sessionId,pending.draft)
     notice('error.draftChanged')
    }finally{pending.hold.release()}
   }
   async function copy(){
    const text=copies.get(sessionId),mounted=owner.current
    if(!text)return
    try{
     await navigator.clipboard.writeText(text)
     if(copies.get(sessionId)===text){
      copies.delete(sessionId)
      publish()
      if(owner.current===mounted)notice('notice.copied')
     }
    }catch{if(owner.current===mounted)notice('error.copy')}
   }
   function restore(){
    if(entry?.restore())entry.editor.focus({preventScroll:true})
    recover(null)
   }
   useLayoutEffect(()=>{
    const button=ref.current
    if(!button)return
    buttons.add(button)
    return ()=>buttons.delete(button)
   },[background,sessionId,inputActions,guarded])
   useLayoutEffect(()=>{
    recover(null);set('idle');notice('');prepare(null)
    return ()=>{
     const r=current.current
     current.current=null
     releaseOwner()
     if(r?.stop&&!r.signal.aborted){
      r.controls?.abort();r.controls=r.done=null
      r.draft.detach()
     }else r?.finish(false,'',true)
    }
   },[sessionId,inputActions])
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
   useLayoutEffect(()=>{
    if(!error)return
    const id=setTimeout(()=>notice(''),3000)
    return ()=>clearTimeout(id)
   },[error])
   if(background){
    const controls={t,anchor:ref,status,error,toggle:()=>task.stopRecording(stopBudget),dismiss:()=>{},confirm:()=>{},
      locked:false,shortcut,setup:null,meter:task.meter,mode:'',original:()=>{},restore:entry?restore:null,onActiveChange,
      background:true,polishingAt:task.polishingAt,copy:copies.has(sessionId)?copy:null}
    return h(BackgroundView,{guarded,pending,controls,restorePending,useInput,locked,entry,recover,owner,releaseOwner})
   }
   return h(SessionView,{t,sessionId,inputActions,locked,onActiveChange,useInput,useConversation,
     ref,current,owner,trigger,entry,recover,error,notice,localStatus,set,setup,prepare,shortcut,
     task,other,status,releaseOwner,keepCopy,copy,restore})
  }
  function SessionView({t,sessionId,inputActions,locked,onActiveChange,useInput,useConversation,
   ref,current,owner,trigger,entry,recover,error,notice,localStatus,set,setup,prepare,shortcut,
   task,other,status,releaseOwner,keepCopy,copy,restore}){
   const directory=ctx.modelDirectories.directoryFor(sessionId)
   const snapshot=()=>directory.store.getSnapshot()
   const chat=useConversation?.(s=>s.views.get('chat'))
   const phase=useInput(s=>s.phase)
   const revision=useInput(s=>s.draftRev)
   const attachments=useInput(s=>s.attachmentIds)
   function bind(r,card,editor){
    current.current=r
    r.done=(message,recovery,unmount)=>{
     current.current=null
     if(unmount)return
     if(ref.current?.closest('.ds-voice')?.contains(document.activeElement))editor?.focus({preventScroll:true})
     if(message==='error.draftChanged'||message==='error.write')keepCopy(sessionId,r.draft)
     notice(message);recover(recovery??null)
    }
    r.controls=new AbortController()
    const signal=r.controls.signal
    const listen=(target,event,fn)=>target.addEventListener(event,fn,{capture:true,signal})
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
   }
   function reconnect(){
    const pending=waiting.get(sessionId)
    const r=active?.sessionId===sessionId?active:null
    const saved=pending??r
    if(!saved?.draft?.detached)return
    const card=ref.current.closest('[data-composer-card]')
    const editor=card?.querySelector('[contenteditable=true]')
    const token=owner.current={attachments}
    const owns=()=>owner.current===token&&ref.current?.closest('[data-composer-card]')===card&&card?.contains(editor)
    if(pending)waiting.delete(sessionId)
    try{
     // DSH replaces this array on every attachment edit, even add-then-remove.
     if(locked||phase!=='plain'||attachments!==saved.attachments)throw new DictationError('error.draftChanged')
     const restored=saved.draft.attach(editor,inputActions,owns,value=>{token.pending=value})
     if(pending){
      recover(restored??null)
      notice(pending.message)
     }else bind(r,card,editor)
    }catch{
     if(!pending)r.finish(false,'',true)
     keepCopy(sessionId,saved.draft)
     notice('error.draftChanged')
    }finally{pending?.hold.release()}
   }
   useLayoutEffect(()=>{
    // Lexical attaches its root in the same React commit as the toolbar.
    const mount=new AbortController()
    queueMicrotask(()=>{if(!mount.signal.aborted)reconnect()})
    return ()=>mount.abort()
   },[sessionId,inputActions])
   useLayoutEffect(()=>{
    if(locked||phase!=='plain'||(owner.current&&owner.current.attachments!==attachments)){
     releaseOwner()
     current.current?.finish(false)
     recover(null);prepare(null)
    }else{
     if(owner.current?.pending&&owner.current.pending.revision!==revision)releaseOwner()
     const r=current.current
     if(r?.draft&&!r.draft.valid())r.finish(false,'error.draftChanged')
     if(entry&&!entry.valid())recover(null)
    }
   },[locked,phase,revision,attachments,entry])
   function returnFocus(){
    if(document.activeElement?.closest('.ds-popup')||document.activeElement===ref.current)
     (trigger.current?.isConnected?trigger.current:ref.current)?.focus({preventScroll:true})
   }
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
    if(active?.stop)return active.stopRecording(stopBudget)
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
    const r=recording(sessionId,attachments)
    const signal=r.signal
    active=current.current=r
    r.done=message=>{current.current=null;notice(message)}
    notice(temporary?'notice.temporary':'');prepare(null);publish()
    let issue='error.editor'
    try{
     if(!desktop&&location.hostname!=='127.0.0.1')throw new DictationError('error.localOnly')
     if(!editor)throw new DictationError('error.editor')
     const insertion=span??inputActions.captureInsertion()
     const draft=r.draft=makeDraft(editor,inputActions,insertion,owns,pending=>{token.pending=pending})
     bind(r,card,editor)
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
     r.hold=retain(sessionId)
     return run(r,directory,ticket,context,prepare,insertion)
    }catch(e){
     if(signal.aborted)return
     handleFailure(r,e,issue)
    }
   }
   return h(Controls,{t,anchor:ref,status,error,toggle:()=>toggle(),dismiss,confirm,setup,onActiveChange,
     meter:task?.meter,mode:other?'':task?.mode,restore:entry?restore:null,original:()=>current.current?.useOriginal(),
     background:false,polishingAt:task?.polishingAt,copy:copies.has(sessionId)?copy:null,locked:locked||phase!=='plain',shortcut})
  }
  ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,priority:-10,locale:id},Button)))
  ctx.effect(()=>ctx.shortcuts.register({id:'dictation.toggle',aliases,label:()=>label('shortcut.toggle'),regions:['editable','page'],modals:[],
    defaults:{'web:windows':{code:'KeyM',modifiers:['primary','shift']},'desktop:windows':{code:'KeyM',modifiers:['primary']}},
    resolve:()=>{
     if(active?.stop)return {status:'handled',run:()=>active.stopRecording(stopBudget)}
     const button=[...buttons].find(b=>b.closest('[data-composer-card]')?.contains(document.activeElement))
     if(button&&!button.disabled)return {status:'handled',run:()=>button.click()}
     return {status:'pass'}
    }}))
 })
}
