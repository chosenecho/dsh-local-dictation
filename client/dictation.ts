import {dictionaries,aliases} from './locales'
import {DictationError,handleFailure} from './errors.mjs'
import {Session} from './session.mjs'
import {audioSender} from './audio-sender.mjs'
import {Controls,installStyle} from './controls'
const desktop=location.protocol==='dsh-app:' && location.host==='app'
import {approvalKey,approved,remember} from './approval.mjs'
function local(signal,action='check'){
 return fetch('/dictation/local',{method:'POST',signal,redirect:'error',headers:{'X-Dictation-Client':desktop?'desktop':'web','X-Dictation-Model':action}})
}
import {createElement as h,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {id,remote,protocol,stopBudget} from '../contract'
import {makeDraft,cancelDictation,undoTranscript} from './draft'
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
  let active=null,held=null
  const key=e=>{
   if(e.key!=='Enter'||!held)return
   if(!e.repeat){held=null;return}
   if(!e.isComposing&&e.keyCode!==229&&held(e.target)){e.preventDefault();e.stopImmediatePropagation()}
  }
  const release=e=>{if(e.type==='blur'||e.key==='Enter')held=null}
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
   useLayoutEffect(()=>{
    const button=ref.current
    buttons.add(button);recover(null)
    set('idle');notice('');setMode('');prepare(null)
    return ()=>{owner.current=null;buttons.delete(button);current.current?.finish(false,'',true)}
   },[sessionId])
   useLayoutEffect(()=>{
    if(locked||phase!=='plain'||(owner.current&&owner.current.attachments!==attachments)){
     owner.current=null
     current.current?.finish(false)
     recover(null);prepare(null)
    }else{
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
     toggle(setup.span,!persisted)
    }else download(setup.destination)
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
     const draft=r.draft=makeDraft(editor,inputActions,insertion,owns)
     // Starting the activity can unmount a focused popover in this frame.
     const previous=document.activeElement
     if(previous&&previous!==editor&&previous!==document.body)requestAnimationFrame(()=>{
      if(!signal.aborted&&owns()&&!previous.isConnected&&document.activeElement===document.body&&document.hasFocus())
       editor.focus({preventScroll:true})
     })
     const listen=(target,event,fn)=>target.addEventListener(event,fn,{capture:true,signal})
     listen(window,'pagehide',()=>r.finish())
     listen(document,'visibilitychange',()=>{if(document.hidden)r.finish()})
     const action=ref.current.closest('.ds-voice')
     // Both hosts render the primary action outside contributed slots.
     // Model and attachment controls can also carry aria-busy.
     const sendButton=()=>Array.from(card.querySelectorAll('button[type=button][aria-label][aria-busy]')).find(
       button=>!card.contains(button.closest('[data-slot],[hidden],[data-composer-overlay]')))
     let primary
     function protect(){
      const next=sendButton()
      if(primary===next)return
      primary?.removeAttribute('data-dictation-blocked')
      primary=next
      primary?.setAttribute('data-dictation-blocked','')
     }
     const observer=new MutationObserver(protect)
     observer.observe(card,{childList:true,subtree:true})
     protect()
     signal.addEventListener('abort',()=>{
      observer.disconnect()
      primary?.removeAttribute('data-dictation-blocked')
     },{once:true})
     const inEditor=target=>{
      if(!editor.contains(target))return false
      const control=target.closest('button,input,textarea,select,[role=dialog],[role=menu],[role=listbox],[role=button],[contenteditable=false]')
      return !control||!editor.contains(control)
     }
     // The session listener disappears on cancellation, before Enter is released.
     const guardRepeat=target=>inEditor(target)||action.contains(target)||sendButton()?.contains(target)
     listen(window,'keydown',e=>{
      if(e.key==='Escape')return cancelDictation(e,editor,action,r)
      if(e.key!=='Enter'||e.defaultPrevented||e.isComposing||e.keyCode===229||!card.contains(e.target))return
      const typing=inEditor(e.target)
      if(!typing&&!sendButton()?.contains(e.target)){
       if(action.contains(e.target)&&e.target.closest('button'))held=guardRepeat
       return
      }
      e.preventDefault();e.stopImmediatePropagation();held=guardRepeat
      if(e.repeat)return
      if(r.stop)r.stopRecording(stopBudget)
      else if(typing)r.finish(true)
     })
     listen(window,'click',e=>{
      if(sendButton()?.contains(e.target)){e.preventDefault();e.stopImmediatePropagation()}
     })
     for(const type of ['beforeinput','compositionstart','paste','drop','cut'])listen(editor,type,()=>r.finish())
     issue='error.start'
     if(snapshot().status==='idle')void directory.load().catch(()=>{})
     const res=await local(signal)
     signal.throwIfAborted()
     if(res.status===409)throw new DictationError('error.busy')
     if(!res.ok&&res.status!==428)throw new DictationError('error.start')
     const ticket=await res.text()
     signal.throwIfAborted()
     function selected(){
      const view=snapshot()
      return view.status==='ready'&&view.routable&&!view.pending?view.current:null
     }
     const route=selected()
     const provider=route?.provider??'',model=route?.model??''
     const destination=route?approvalKey(provider,model):null
     const needsConsent=destination&&!approved(destination)
     if(res.status===428||needsConsent){
      r.finish()
      prepare({kind:res.status===428?'install':'consent',mb:Math.ceil(Number(ticket)/1e6),
        resume:res.headers.get('X-Dictation-Resume')==='1',span:insertion,
        destination:needsConsent?destination:null,model:route?provider+' / '+model:null})
      return
     }
     if(!draft.valid())throw new DictationError('error.draftChanged')
     if(document.activeElement===ref.current)editor.focus({preventScroll:true})
     const context=(draft.nearby+'\n'+recent(chat)).slice(0,800)
     let available=!!route,configured=false
     setMode(available?'':'mode.unavailable')
     const off=directory.store.subscribe(()=>{
      if(signal.aborted)return
      const next=selected()
      if(!route)return
      if(next&&(next.model!==model||next.provider!==provider))
       return r.finish(false,'error.modelChanged')
      // DSH refreshes its catalog during locale changes. Loading alone does
      // not revoke a confirmed route. The Host rechecks it before calling.
      if(snapshot().status==='loading'&&!snapshot().pending)return
      if(!available||next)return
      available=false
      setMode('mode.unavailable')
      if(configured)try{r.stream.send({routeAvailable:available})}catch{r.interrupt()}
     })
     signal.addEventListener('abort',off,{once:true})
     const stream=r.stream=ctx.remote.dictation.listen(sessionId,ticket,signal)
     let sender
     for await(const e of stream){
      if(signal.aborted)return
      if(e.type==='ready'){
       if(e.protocol!==protocol)throw new DictationError('error.version')
       stream.send({provider,model,context})
       configured=true
       if(route&&!available)stream.send({routeAvailable:false})
       const audio={send:frame=>stream.send(frame),end:()=>stream.send({audioEnd:true})}
       sender=audioSender(audio,e.window,signal,()=>r.interrupt('error.lag'))
       issue='error.micUnavailable'
       r.listening(await capture(signal,sender.push,msg=>r.interrupt(msg),r.meter,()=>set('waiting')))
       issue='error.interrupted'
      }else if(e.type==='ack')sender.acknowledge(e.seq)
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
