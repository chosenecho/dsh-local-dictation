import {createElement as h,useLayoutEffect,useState,useRef} from 'react'
import {createPortal} from 'react-dom'

const css=`
.ds-voice{display:flex;justify-content:flex-end;align-items:center;gap:12px;white-space:nowrap;color:var(--dsw-alias-label-secondary,inherit);font:12px/20px var(--dsw-font-family,system-ui)}
.ds-voice button,.ds-popup button{border:0;background:none;color:inherit;cursor:pointer;font:inherit}
.ds-voice .ds-mic{box-sizing:border-box;display:grid;place-items:center;width:32px;height:32px;flex:none;padding:0;border-radius:50%;color:var(--dsw-alias-label-primary,inherit)}
.ds-mic:hover:not(:disabled),.ds-popup button:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.ds-voice button:disabled{cursor:default;color:inherit}
.ds-voice button:focus-visible,.ds-popup button:focus-visible{outline:2px solid var(--dsw-alias-button-info-fill,#4176e6);outline-offset:1px}
.ds-voice{--voice-red:light-dark(#c4424a,#ff949a)}
[data-theme=dark] .ds-voice{--voice-red:#ff949a}
.ds-voice .ds-mic[data-state=listening]{color:var(--voice-red);background:color-mix(in srgb,currentColor 11%,transparent)}
.ds-voice .ds-mic[data-state=listening]:hover{background:color-mix(in srgb,currentColor 19%,transparent)}
.ds-meter,.ds-wave{display:flex;align-items:center;gap:10px}
.ds-wave{height:22px;gap:3px;color:var(--voice-red)}
.ds-wave i{background:currentColor;width:3px;height:3px;border-radius:4px;transition:height 85ms linear}
.ds-meter time{font:500 13px/20px "Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
.ds-voice .ds-original{color:var(--dsw-alias-button-info-fill,#4176e6);padding:3px 5px;border-radius:7px}
.ds-original:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
.ds-voice[data-small]{gap:6px}
.ds-voice[data-small] .ds-wave{gap:2px}
.ds-voice[data-small][data-background] .ds-wave{display:none}
.ds-voice[data-small] .ds-meter{gap:5px}
.ds-voice[data-narrow] .ds-wave{gap:1px}
.ds-voice[data-narrow] .ds-wave i{width:2px}
.ds-voice[data-small] .ds-original,.ds-voice[data-small] .ds-stage{white-space:normal;line-height:15px;overflow-wrap:anywhere;text-align:center}
.ds-voice[data-small] .ds-stage{max-width:26vw}
.ds-voice[data-small] .ds-original{max-width:38vw}
.ds-voice[data-small] .ds-restore{max-width:min(30vw,110px)}
.ds-voice[data-small][data-background] .ds-original{max-width:min(30vw,110px)}
.ds-popup{position:fixed;z-index:10000;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(330px,calc(100vw - 24px));padding:8px 13px;border-radius:12px;background:var(--dsw-specific-input-major,Canvas);color:var(--dsw-alias-label-primary,CanvasText);box-shadow:var(--dsw-elevation-soft,0 0 0 1px #8883,0 4px 16px #0002);font:13px/1.6 var(--dsw-font-family,system-ui);overflow-wrap:anywhere}
.ds-popup[data-panel]{pointer-events:auto;padding:18px;width:322px;border-radius:18px;max-height:65vh;overflow:auto}
.ds-popup strong{font-size:15px}
.ds-popup p{margin:7px 0 12px;color:var(--dsw-alias-label-secondary,inherit)}
.ds-popup small{font-size:12px;display:block;border-top:1px solid var(--dsw-alias-border-l2,#8883);padding-top:10px;margin-top:12px}
.ds-detail,.ds-buttons{display:flex;gap:8px;justify-content:space-between}
.ds-detail span{text-align:end}
.ds-buttons{justify-content:flex-end;flex-wrap:wrap;margin-top:12px}
.ds-buttons button{max-width:100%;white-space:normal;text-wrap:balance;overflow-wrap:anywhere}
.ds-popup button{padding:6px 12px;border-radius:9px}
.ds-popup .ds-confirm,.ds-popup .ds-confirm:hover{color:white;background:#4176e6}
.ds-popup progress{display:block;width:100%;margin:14px 0 6px;accent-color:#4176e6;height:8px}
.ds-sr{position:absolute;clip-path:inset(50%);overflow:hidden;width:1px;height:1px;white-space:nowrap}
[data-dictation-blocked]{opacity:.4!important;cursor:default!important}
.ds-spin{animation:ds-spin .9s linear infinite}
@keyframes ds-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.ds-spin{animation:none}.ds-wave i{transition:none}}
`
export function installStyle(ctx){
 const style=document.createElement('style')
 style.textContent=css
 document.head.append(style)
 ctx.on('dispose',()=>style.remove())
}

// RC.1 menus can keep focus on an unmarked trigger. Editors can consume Escape
// at the target, and session search clears its text without preventDefault().
export function listenEscape(signal,card,dismiss,panel=null){
 const deferred=new WeakMap<KeyboardEvent,{editor:HTMLElement|null,field:HTMLInputElement|HTMLTextAreaElement|null}>()
 const visible=el=>!el.closest('[hidden],[aria-hidden=true],[inert]')&&
   el.checkVisibility({visibilityProperty:true,opacityProperty:true})
 function take(e){
  e.preventDefault();e.stopImmediatePropagation();dismiss()
 }
 window.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.isComposing||e.keyCode===229||e.defaultPrevented)return
  const target=e.target as HTMLElement
  if(!target.closest)return take(e)
  if(panel?.contains(target))return take(e)
  const owner=target.closest('[data-composer-card]')
  if(owner&&owner!==card)return
  if(target.closest('[role=dialog],[role=menu],[role=listbox]'))return
  if(card.querySelector('[contenteditable=true]')?.contains(target)){
   if([...card.querySelectorAll('[data-composer-overlay] [role=listbox]')].some(visible))return
  }else{
   const field=target.closest<HTMLInputElement|HTMLTextAreaElement>('input,textarea')
   // Native search clears after bubbling, but only if the field is editable.
   if(field?.type==='search'&&field.value&&!field.readOnly)return
   const editor=field??(target.isContentEditable?target:null)
   if(editor||
      (target.closest('button')&&[...document.querySelectorAll('[role=menu]')].some(visible))){
    deferred.set(e,{editor:editor?.isConnected?editor:null,field:field?.value?field:null})
    return
   }
  }
  take(e)
 },{capture:true,signal})
 window.addEventListener('keydown',e=>{
  const pending=deferred.get(e)
  if(!pending||e.defaultPrevented)return
  // GoalBar's onCancel unmounts InlineEditor during this key without preventDefault().
  if(pending.editor?.isConnected===false||pending.field?.value==='')return
  take(e)
 },{signal})
}

// Outside the editor's clipping and layout contexts. Only first-time setup accepts input.
function Popup({anchor,panel,children,dismiss,title}){
 const ref=useRef(null),close=useRef(dismiss)
 close.current=dismiss
 useLayoutEffect(()=>{
  const el=ref.current,button=anchor.current,card=button.closest('[data-composer-card]')
  const ctrl=new AbortController(),options={capture:true,signal:ctrl.signal}
  function place(){
   const rect=button.getBoundingClientRect(),box=card.getBoundingClientRect()
   el.style.right=Math.max(12,Math.min(innerWidth-el.offsetWidth-12,innerWidth-rect.right))+'px'
   el.style.top=Math.max(8,box.top-el.offsetHeight-8)+'px'
  }
  place()
  const observer=new ResizeObserver(place)
  observer.observe(el);observer.observe(card)
  window.addEventListener('resize',place,options)
  window.addEventListener('scroll',place,options)
  if(panel){
   window.addEventListener('pointerdown',e=>{if(panel!=='download'&&!el.contains(e.target)&&!button.contains(e.target))close.current()},options)
   listenEscape(ctrl.signal,card,()=>close.current(),el)
   el.querySelector('.ds-confirm,button:last-child')?.focus({preventScroll:true})
  }
  return ()=>{observer.disconnect();ctrl.abort()}
 },[panel])
 return createPortal(h('div',{ref,className:'ds-popup','data-panel':panel?'':undefined,role:panel?'dialog':'status','aria-label':title},children),document.body)
}

function Meter({meter}){
 const bars=useRef(null),clock=useRef(null)
 useLayoutEffect(()=>{
  const history=Array(9).fill(0)
  function update(){
   if(document.hidden)return
   const now=performance.now()
   const seconds=Math.floor((now-meter.started)/1000)
   const label=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
   if(clock.current.textContent!==label)clock.current.textContent=label
   history.shift()
   history.push(now-meter.updated<180?meter.level:0)
   for(let i=0;i<9;i++)bars.current.children[i].style.height=Math.round(3+17*history[i])+'px'
  }
  update()
  const timer=setInterval(update,75)
  return ()=>clearInterval(timer)
 },[meter])
 return h('span',{className:'ds-meter','aria-hidden':true},
  h('span',{className:'ds-wave',ref:bars},Array.from({length:9},(_,key)=>h('i',{key}))),
  h('time',{ref:clock}))
}

function Panel({t,anchor,setup,dismiss,confirm}){
 const {kind,model,mb,left,total,resume}=setup
 const busy=kind==='download',consent=kind==='consent'
 const title=t(busy?'download.title':consent?'setup.consent':'setup.title')
 const privacy=model&&t('setup.privacy',{model})
 const action=consent?'action.start':model?(resume?'action.resumeEdit':'action.downloadEdit'):
  (resume?'action.resume':'action.download')
 const detail=(name,value)=>h('div',{className:'ds-detail'},name,h('span',null,value))
 const progress=total?Math.max(0,1-left/total):undefined
 return h(Popup,{anchor,panel:kind,title,dismiss},
  h('strong',null,title),
  busy?h('div',null,h('progress',{value:progress,max:1,'aria-label':title}),
   total?detail(left?t('download.progress',{done:Math.floor((total-left)/1e6),total:Math.ceil(total/1e6)}):
    t('download.verifying'),Math.floor(progress*100)+'%'):t('download.preparing')):
  consent?h('p',null,privacy):h('div',null,
   h('p',null,t('setup.languages')),
   detail(t(resume?'setup.remaining':'setup.size'),t('setup.about',{mb})),
   detail(t('setup.source'),'Hugging Face / GilgameshWind'),h('small',null,privacy||t('mode.unavailable'))),
  h('div',{className:'ds-buttons'},
   h('button',{type:'button',onClick:dismiss},t(busy?'action.cancel':'action.later')),
   !busy&&h('button',{type:'button',className:'ds-confirm',onClick:confirm},t(action))))
}

export function Controls({t,anchor,status,error,toggle,dismiss,locked,shortcut,setup,confirm,meter,mode,original,restore,onActiveChange,background=false,copy,polishingAt}){
 const [width,resize]=useState(800),[slow,delay]=useState(false),[showTip,tip]=useState(false)
 const [result,announce]=useState('')
 const idle=status==='idle',live=status==='listening',busy=status==='download'
 const preparing=status==='starting',polish=status==='polishing',ending=polish||status==='draining'
 const small=width<630,expanded=!background&&width<565&&(live||ending||preparing||busy)
 useLayoutEffect(()=>{
  const card=anchor.current.closest('[data-composer-card]')
  const observer=new ResizeObserver(([entry])=>resize(entry.contentRect.width))
  observer.observe(card)
  return ()=>observer.disconnect()
 },[])
 useLayoutEffect(()=>{
  if(!expanded)return
  onActiveChange?.(true)
  return ()=>onActiveChange?.(false)
 },[expanded,onActiveChange])
 useLayoutEffect(()=>{
  if(live)announce('a11y.ended')
  if(preparing||error)announce('')
 },[status,error])
 useLayoutEffect(()=>{
  delay(false);tip(false)
  if(!preparing&&!polish)return
  const elapsed=polish&&polishingAt!=null?performance.now()-polishingAt:0
  const t=setTimeout(()=>delay(true),polish?Math.max(0,2000-elapsed):220)
  return ()=>clearTimeout(t)
 },[status,polishingAt])
 const canKeep=polish&&slow&&!background
 const stageKey=live?mode:polish?(small?'status.editingShort':'status.editing'):
  ending?(small?'status.finishingShort':'status.finishing'):busy?'status.downloading':preparing&&slow?'status.loading':''
 const stage=stageKey?t(stageKey):''
 const label=background&&live?t('action.background'):ending?stage:t(idle?'action.start':live?'action.stop':busy?'action.cancelDownload':'action.cancelSetup')
 const hint=key=>key?t('hint.shortcut',{action:label,key}):label
 const description=idle?hint(shortcut):live?hint(background?shortcut:'Enter'):t(ending?'hint.closed':'hint.cancel')
 const message=error?(typeof error==='string'?t(error):t(error.key,{reason:t(error.reason)})):(showTip?description:'')
 const announcement=live&&background?label:live?(mode?t('a11y.mode',{mode:stage}):t('a11y.live')):
  ending?t(canKeep?'a11y.original':'a11y.ending',{stage}):stage||(restore?t('action.restore'):result?t(result):'')
  const own=idle||background
  return h('div',{className:'ds-voice','aria-busy':!background&&(preparing||live||ending),'data-background':background?'':undefined,'data-small':small?'':undefined,'data-narrow':width<355?'':undefined},
   stage&&h('span',{className:'ds-stage','aria-hidden':true},stage),
   own&&copy&&h('button',{className:'ds-original ds-copy',type:'button',onMouseDown:e=>e.preventDefault(),onClick:copy},t('action.copy')),
   own&&restore&&h('button',{className:'ds-original ds-restore',type:'button',onMouseDown:e=>e.preventDefault(),onClick:restore,'aria-keyshortcuts':'Control+z'},t('action.restore')),
   live&&h(Meter,{meter}),
   canKeep&&h('button',{className:'ds-original',type:'button',onMouseDown:e=>e.preventDefault(),onClick:original},t('action.original')),
  h('button',{type:'button',id:'dictation',className:'ds-mic',ref:anchor,'data-state':status,
   'aria-label':label,'aria-description':description,disabled:locked||ending,
   onPointerEnter:()=>tip(true),onPointerLeave:()=>tip(false),onFocus:()=>tip(true),onBlur:()=>tip(false),
   onMouseDown:e=>e.preventDefault(),onClick:setup?dismiss:toggle},
   h('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round','aria-hidden':true,className:!idle&&!live?'ds-spin':undefined},
    idle?h('path',{d:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6'}):live?h('rect',{x:5.5,y:5.5,width:13,height:13,rx:2.8,fill:'currentColor',stroke:'none'}):h('path',{d:'M21 12a9 9 0 1 1-9-9'}))),
  h('span',{className:'ds-sr',role:'status'},announcement),
  setup?h(Panel,{t,anchor,setup,dismiss,confirm}):message?h(Popup,{anchor},message):null)
}
