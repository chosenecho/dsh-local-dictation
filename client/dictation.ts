import {audioSender} from './audio-sender.mjs'
import {Controls,installStyle} from './controls'
const desktop=location.protocol==='dsh-app:' && location.host==='app'
const privacy=model=>model?'音频仅在本机识别。停止后，本次完整转写和必要语境交给 '+model+' 整理。使用远程模型时文字会发往远程，可能产生用量。':'当前模型不可用，仅本地转写'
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
  let active=null,held=false,lastProvider=null
  const key=e=>{
   if(e.key==='Enter'&&held&&e.repeat){e.preventDefault();e.stopImmediatePropagation()}
  }
  const release=()=>{held=false}
  window.addEventListener('keydown',key,true)
  window.addEventListener('keyup',release,true)
  window.addEventListener('blur',release)
  ctx.on('dispose',()=>{
   window.removeEventListener('keydown',key,true)
   window.removeEventListener('keyup',release,true)
   window.removeEventListener('blur',release)
  })
  function Button({sessionId,inputActions,locked,useInput,useConversation}){
   const [status,set]=useState('idle')
   const [error,notice]=useState('')
   const ref=useRef(null),current=useRef(null)
   const [disclosure,explain]=useState('')
   const [setup,prepare]=useState(null)
   const catalog=ctx.shortcuts.catalog
   const shortcut=useSyncExternalStore(fn=>catalog.subscribe(fn),()=>catalog.getSnapshot()).find(c=>c.id==='dictation.toggle')?.keys.join('+')
   const directory=ctx.modelDirectories.directoryFor(sessionId)
   const snapshot=()=>directory.store.getSnapshot()
   const routeInfo=useSyncExternalStore(fn=>directory.store.subscribe(fn),snapshot)
   const chat=useConversation?.(s=>s.views.get('chat'))
   const phase=useInput(s=>s.phase)
   useLayoutEffect(()=>{
    const button=ref.current
    buttons.add(button)
    set('idle');notice('');explain('');prepare(null)
    return ()=>{buttons.delete(button);current.current?.finish(false,'',true)}
   },[sessionId])
   useLayoutEffect(()=>{if(locked||phase!=='plain')current.current?.finish(false)},[locked,phase])
   function dismiss(){notice('');prepare(null)}
   async function download(){
    if(active||current.current)return
    const ctrl=new AbortController(),signal=ctrl.signal
    function finish(_undo=false,msg='',unmount=false){
     if(signal.aborted)return
     ctrl.abort()
     active=current.current=null
     if(!unmount){set('idle');prepare(null);notice(msg)}
    }
    active=current.current={finish}
    set('download');notice('正在准备 X-ASR')
    window.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish()}},{signal,capture:true})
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
       if(data.done)return finish()
       if(signal.aborted)return
       prepare({progress:Math.max(0,1-data.left/data.total)})
       notice('正在下载 X-ASR，剩余 '+Math.ceil(data.left/1e6)+' MB')
      }
     }
     throw Error()
    }catch{finish(false,'语音模型下载未完成')}
   }
   async function toggle(){
    if(current.current){
      const r=current.current
      if(!r.stop)return r.finish(false)
      if(!r.stopping){
       r.stopping=true;notice('');set('ending')
       const stoppingAt=Date.now()
       r.timeout=setTimeout(()=>r.finish(false,'识别收尾超时'),stopBudget)
       try{
        r.stop()
        r.stream.send({stoppingAt})
       }catch{r.finish(false,'听写中断')}
      }
      return
    }
    if(locked||phase!=='plain')return
    if(active)return notice('另一窗口正在听写')
    prepare(null)
    const card=ref.current.closest('[data-composer-card]')
    const editor=card?.querySelector('[contenteditable=true]')
    const controller=new AbortController(),signal=controller.signal
    const r={finish,stop:null,stopping:false,timeout:null}
    let issue='无法定位听写输入框'
    let draft,stream,sender,rev=0,committed=false
    function finish(undo=false,message='',unmount=false){
      if(current.current!==r)return
      current.current=null;active=null
      clearTimeout(r.timeout)
      controller.abort()
      stream?.dispose()
      try{draft?.close(undo)}catch{message='已保留手动修改'}
      if(!unmount)explain('')
      if(!unmount){set('idle');notice(message)}
    }
    active=current.current=r
    notice('');set('starting')
    r.timeout=setTimeout(()=>finish(false,'本地识别启动超时'),90000)
    try{
     if(!editor||(!desktop&&location.hostname!=='127.0.0.1'))throw Error('仅支持本机 DSH 输入框')
     draft=makeDraft(editor,inputActions)
     issue='无法读取当前会话模型'
     const listen=(target,event,fn)=>target.addEventListener(event,fn,{capture:true,signal})
     listen(window,'pagehide',()=>finish())
     listen(document,'visibilitychange',()=>{if(document.hidden)finish()})
     listen(window,'keydown',e=>{
      if(e.isComposing||e.keyCode===229)return
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(true)}
      if(e.key==='Enter'&&card.contains(e.target)){
       e.preventDefault();e.stopImmediatePropagation();held=true
       if(r.stop&&!r.stopping&&!e.repeat)toggle()
      }
     })
     listen(window,'click',e=>{
      if(card.contains(e.target)&&e.target.closest('button[aria-busy]')){e.preventDefault();e.stopImmediatePropagation()}
     })
     for(const type of ['beforeinput','compositionstart','paste','drop','cut'])listen(editor,type,()=>finish(false,'已停止听写，保留手动编辑'))
     if(snapshot().status==='idle')void directory.load().catch(()=>{})
     signal.throwIfAborted()
     function selected(){
      const view=snapshot()
      return view.status==='ready'&&view.routable&&!view.pending?view.current:null
     }
     const route=selected()
     const provider=route?.provider??'',model=route?.model??''
     if(lastProvider!==provider)explain(model?'音频留在本机。停止后，当前模型整理本次完整转写和必要语境。远程调用可能产生用量。':'麦克风用于本机语音识别')
     const context=(draft.nearby+'\n'+recent(chat)).slice(0,800)
     // Never bind a new provider mid-recording. A missing snapshot is not a switch.
     let available=!!route,configured=false
     const off=directory.store.subscribe(()=>{
      if(!route||signal.aborted)return
      const next=selected()
      if(next&&(next.model!==model||next.provider!==provider))
       return finish(false,'模型已切换，已停止听写')
      if(available===!!next)return
      available=!!next
      if(!configured)return
      try{stream.send({routeAvailable:available})}
      catch{return finish(false,'听写中断')}
      if(!r.stopping)notice(available?'':'仅本地转写')
     })
     signal.addEventListener('abort',off,{once:true})
     issue='听写未启动'
     const res=await local(signal)
     if(res.status===409)throw Error('听写服务正忙')
     if(res.status===428){
      const mb=Math.ceil(Number(await res.text())/1e6)
      signal.throwIfAborted()
      prepare({progress:0})
      return finish(false,'准备模型 · X-ASR 中文 / 英文 · Hugging Face / GilgameshWind · 下载约 '+mb+' MB，需至少 '+mb+' MB 可用空间')
     }
     if(!res.ok)throw Error('听写未启动')
     const ticket=await res.text()
     signal.throwIfAborted()
     stream=ctx.remote.dictation.listen(sessionId,ticket,signal)
     for await(const e of stream){
      if(signal.aborted)return
      if(e.type==='ready'){
       if(e.protocol!==protocol)throw Error('听写插件版本不一致')
       issue='听写未启动'
       stream.send({provider,model,context})
       configured=true
       if(route&&!available)stream.send({routeAvailable:false})
       r.stream=stream
       // Keep control messages flowing until the Host has drained the ASR tail.
       const audio={send:frame=>stream.send(frame),end:()=>stream.send({audioEnd:true})}
       sender=audioSender(audio,e.window,signal,()=>finish(false,draft.hasText?'识别持续延迟，已停止并保留文字':'识别持续延迟，听写已停止'))
       issue='麦克风不可用'
       r.stop=await capture(signal,sender.push,()=>finish(false,draft.hasText?'听写中断，已保留文字':'听写中断'))
       if(signal.aborted)return
       lastProvider=provider;explain('')
       issue='听写中断'
       clearTimeout(r.timeout);notice(available?'':'仅本地转写');set('listening')
      }else if(e.type==='ack')sender.acknowledge(e.seq)
      else if(e.type==='error')throw Error(r.stop?'听写中断':'语音模型加载失败')
      else if(e.type==='done'){
       // Empty recognition may have temporarily replaced a selected phrase.
       if(!committed&&!draft.hasText)return finish(true,'未听到语音')
       return finish(false,r.deferred??'')
      }else if(!committed&&e.rev>rev){
       rev=e.rev
       if(e.type==='partial'){
        draft.updatePartial(e)
        await new Promise(resolve=>setTimeout(resolve,0))
       }else if(e.type==='commit'){
        if(!r.stopping)throw Error('听写结果异常')
        draft.commitAll(e)
        committed=true
        if(e.fallback&&model)r.deferred='未整理，已保留原转写'
       }
      }
     }
     finish(false,draft.hasText?'听写中断，已保留文字':'听写中断')
    }catch(e){
     if(!signal.aborted&&r.stop&&draft?.hasText&&(!/^[一-龥]/.test(e.message)||e.message==='听写中断'))return finish(false,'听写中断，已保留文字')
     if(!signal.aborted)finish(false,e.name==='NotAllowedError'?'麦克风未授权':e.name==='NotReadableError'?'麦克风不可用':e.name==='NotFoundError'?'未找到麦克风':/^[一-龥]/.test(e.message)?e.message.slice(0,60):issue)
    }
   }
   return h(Controls,{anchor:ref,status,error,toggle,disclosure,dismiss,locked:locked||phase!=='plain',shortcut,setup,download,
     privacy:privacy(routeInfo.routable&&routeInfo.current?routeInfo.current.provider+' / '+routeInfo.current.model:'')})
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
