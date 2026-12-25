import {Session} from './session.mjs'
import {audioSender} from './audio-sender.mjs'
import {Controls,installStyle} from './controls'
const desktop=location.protocol==='dsh-app:' && location.host==='app'
// Bump the scope if the data shared for editing changes.
const approvalKey=(provider,model)=>'dsh-local-dictation:editing:v1:'+JSON.stringify([provider,model])
const temporaryApprovals=new Set<string>()
function approved(key:string){
 try{return localStorage.getItem(key)==='1'||temporaryApprovals.has(key)}
 catch{return temporaryApprovals.has(key)}
}
function remember(key:string){
 try{localStorage.setItem(key,'1')}
 catch{temporaryApprovals.add(key)}
}
function local(signal,action='check'){
 return fetch('/dictation/local',{method:'POST',signal,redirect:'error',headers:{'X-Dictation-Client':desktop?'desktop':'web','X-Dictation-Model':action}})
}
import {createElement as h,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {remote,protocol,stopBudget} from '../contract'
import {makeDraft} from './draft'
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
export const inject=['remote','slots','shortcuts']
export async function apply(ctx){
 installStyle(ctx)
 const dispose=await ctx.remote.$mount(remote)
 ctx.on('dispose',dispose)
 await ctx.inject(['remote.dictation','slots','shortcuts','modelDirectories'],ctx=>{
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
  function Button({sessionId,inputActions,locked,onActiveChange,useInput,useConversation}){
   const [status,set]=useState('idle')
   const [error,notice]=useState('')
   const ref=useRef(null),current=useRef(null)
   const [mode,setMode]=useState('')
   const [setup,prepare]=useState(null)
   const catalog=ctx.shortcuts.catalog
   const shortcut=useSyncExternalStore(fn=>catalog.subscribe(fn),()=>catalog.getSnapshot()).find(c=>c.id==='dictation.toggle')?.keys.join('')
   const directory=ctx.modelDirectories.directoryFor(sessionId)
   const snapshot=()=>directory.store.getSnapshot()

   const chat=useConversation?.(s=>s.views.get('chat'))
   const phase=useInput(s=>s.phase)
   useLayoutEffect(()=>{
    const button=ref.current
    buttons.add(button)
    set('idle');notice('');setMode('');prepare(null)
    return ()=>{buttons.delete(button);current.current?.finish(false,'',true)}
   },[sessionId])
   useLayoutEffect(()=>{if(locked||phase!=='plain')current.current?.finish(false)},[locked,phase])
   useLayoutEffect(()=>{
    if(!error)return
    const id=setTimeout(()=>notice(''),3000)
    return ()=>clearTimeout(id)
   },[error])
   function dismiss(){
    if(status==='download')current.current?.finish(false,'已取消下载')
    prepare(null)
    ref.current?.focus({preventScroll:true})
   }
   function confirm(){
    if(locked||phase!=='plain'||active)return
    prepare(null)
    if(setup.kind==='consent'){
     remember(setup.destination)
     toggle(setup.span)
    }else download(setup.destination)
   }
   async function download(destination){
    if(active||current.current)return
    const ctrl=new AbortController(),signal=ctrl.signal
    function finish(_undo=false,msg='',unmount=false){
     if(signal.aborted)return
     ctrl.abort()
     active=current.current=null
     if(!unmount){set('idle');prepare(null);notice(msg);ref.current?.focus({preventScroll:true})}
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
        if(destination)remember(destination)
        return finish(false,'模型已就绪')
       }
       prepare({kind:'download',left:data.left,total:data.total})
      }
     }
     throw Error()
    }catch{finish(false,'语音模型下载未完成')}
   }
   async function toggle(span=null){
    if(current.current)return current.current.stopRecording?.(stopBudget)
    if(locked||phase!=='plain')return
    if(active)return notice('另一窗口正在听写')
    const card=ref.current.closest('[data-composer-card]')
    const editor=card?.querySelector('[contenteditable=true]')
    const r=new Session(set,(message,unmount)=>{
     if(current.current!==r)return
     active=current.current=null
     if(!unmount){set('idle');notice(message);setMode('')}
    })
    const signal=r.signal
    active=current.current=r
    notice('');prepare(null);set('starting')
    let issue='无法定位听写输入框'
    try{
     if(!editor||(!desktop&&location.hostname!=='127.0.0.1'))throw Error('仅支持本机 DSH 输入框')
     const insertion=span??inputActions.captureInsertion()
     const draft=r.draft=makeDraft(editor,inputActions,insertion)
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
     observer.observe(toolbar,{childList:true})
     protect()
     signal.addEventListener('abort',()=>{
      observer.disconnect()
      primary?.removeAttribute('data-dictation-blocked')
     },{once:true})
     listen(window,'keydown',e=>{
      if(e.isComposing||e.keyCode===229)return
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();r.finish(true);return}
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
     issue='听写未启动'
     if(snapshot().status==='idle')void directory.load().catch(()=>{})
     const res=await local(signal)
     signal.throwIfAborted()
     if(res.status===409)throw Error('听写服务正忙')
     if(!res.ok&&res.status!==428)throw Error('听写未启动')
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
        destination:needsConsent?destination:null,model:needsConsent?provider+' / '+model:null})
      return
     }
     editor.focus({preventScroll:true})
     const context=(draft.nearby+'\n'+recent(chat)).slice(0,800)
     let available=!!route,configured=false
     setMode(available?'':'仅转写')
     const off=directory.store.subscribe(()=>{
      if(!route||signal.aborted)return
      const next=selected()
      if(next&&(next.model!==model||next.provider!==provider))
       return r.finish(false,'模型已切换，已停止听写')
      if(available===!!next)return
      available=!!next
      setMode(available?'':'模型暂不可用')
      if(configured)try{r.stream.send({routeAvailable:available})}catch{r.interrupt()}
     })
     signal.addEventListener('abort',off,{once:true})
     const stream=r.stream=ctx.remote.dictation.listen(sessionId,ticket,signal)
     let sender
     for await(const e of stream){
      if(signal.aborted)return
      if(e.type==='ready'){
       if(e.protocol!==protocol)throw Error('听写插件版本不一致')
       stream.send({provider,model,context})
       configured=true
       if(route&&!available)stream.send({routeAvailable:false})
       const audio={send:frame=>stream.send(frame),end:()=>stream.send({audioEnd:true})}
       sender=audioSender(audio,e.window,signal,()=>r.interrupt('识别持续延迟'))
       issue='麦克风不可用'
       r.listening(await capture(signal,sender.push,msg=>r.interrupt(msg),r.meter))
       issue='听写中断'
      }else if(e.type==='ack')sender.acknowledge(e.seq)
      else if(e.type==='error')throw Error(r.stop?'听写中断':'语音模型加载失败')
      else{
       r.accept(e)
       if(e.type==='partial')await new Promise(resolve=>setTimeout(resolve,0))
      }
     }
     r.interrupt()
    }catch(e){
     if(signal.aborted)return
     const reason={NotAllowedError:'麦克风未授权',NotReadableError:'麦克风不可用',NotFoundError:'未找到麦克风'}[e.name]
     if(r.stop&&(!/^[一-龥]/.test(e.message)||e.message==='听写中断'))return r.interrupt()
     r.finish(false,reason??(/^[一-龥]/.test(e.message)?e.message.slice(0,60):issue))
    }
   }
   return h(Controls,{anchor:ref,status,error,toggle:()=>toggle(),dismiss,confirm,setup,onActiveChange,
     meter:current.current?.meter,mode,original:()=>current.current?.useOriginal(),locked:locked||phase!=='plain',shortcut})
  }
  ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,priority:-10},Button)))
  ctx.effect(()=>ctx.shortcuts.register({id:'dictation.toggle',aliases:['语音输入','听写'],label:()=> '本地听写',regions:['editable','page'],modals:[],
    defaults:{'web:windows':{code:'KeyM',modifiers:['primary','shift']},'desktop:windows':{code:'KeyM',modifiers:['primary']}},
    resolve:()=>{
     const button=[...buttons].find(b=>b.closest('[data-composer-card]')?.contains(document.activeElement))
     if(button&&!button.disabled)return {status:'handled',run:()=>button.click()}
     return {status:'pass'}
    }}))
 })
}
