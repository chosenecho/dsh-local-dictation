import {createElement as h,Fragment,useLayoutEffect,useState,useRef} from 'react'
import {createPortal} from 'react-dom'

const css=`
.ds-mic{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:32px;height:32px;padding:0 7px;border:0;border-radius:16px;background:transparent;color:inherit;cursor:pointer;white-space:nowrap;font:inherit;font-size:13px;line-height:18px}
.ds-mic:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.ds-mic:disabled{cursor:default}
.ds-mic:focus-visible,.ds-popup button:focus-visible{outline:2px solid currentColor;outline-offset:1px}
.ds-mic[data-state=listening]{color:light-dark(#aa2530,#ffaaaa);background:color-mix(in srgb,currentColor 12%,transparent);padding-inline:10px}
[data-theme=dark] .ds-mic[data-state=listening]{color:#ffaaaa}
.ds-mic[data-state=listening]:hover{background:color-mix(in srgb,currentColor 18%,transparent)}
.ds-mic[data-state=ending]{color:var(--dsw-alias-label-secondary,inherit)}
.ds-popup{position:fixed;z-index:10000;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(300px,calc(100vw - 24px));padding:7px 11px;border-radius:10px;background:light-dark(#fff,#323236);color:light-dark(#242427,#f1f1f2);box-shadow:0 0 0 1px #8883,0 4px 16px #0002;font:13px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
.ds-popup[data-panel]{pointer-events:auto;padding:14px;max-height:50vh;overflow:auto}
.ds-popup button{display:block;margin-top:10px;border:none;border-radius:8px;padding:6px 12px;color:white;background:#365cc1;cursor:pointer}
.ds-popup progress{display:block;width:100%;margin-top:6px}
.ds-sr{position:absolute;clip-path:inset(50%);overflow:hidden;width:1px;height:1px;white-space:nowrap}
[data-composer-card]:has(.ds-mic[data-active]) button[aria-busy]{opacity:.45;cursor:default}
.ds-spin{animation:ds-spin 1s linear infinite}
@keyframes ds-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.ds-spin{animation:none}}
`
export function installStyle(ctx){
 const style=document.createElement('style')
 style.textContent=css
 document.head.append(style)
 ctx.on('dispose',()=>style.remove())
}

// Outside the editor's clipping and layout contexts. Only first-time setup accepts input.
function Popup({anchor,panel,children,dismiss}){
 const ref=useRef(null)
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
   window.addEventListener('pointerdown',e=>{if(!el.contains(e.target)&&!button.contains(e.target))dismiss()},options)
   window.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();dismiss();button.focus()}},options)
   el.querySelector('button')?.focus({preventScroll:true})
  }
  return ()=>{observer.disconnect();ctrl.abort()}
 },[panel])
 return createPortal(h('div',{ref,className:'ds-popup','data-panel':panel?'':undefined,role:panel?'dialog':'status','aria-label':panel?'准备语音模型':undefined},children),document.body)
}
export function Controls({anchor,status,error,toggle,dismiss,locked,shortcut,privacy,setup,download,disclosure}){
 const [small,compact]=useState(false),[slow,delay]=useState(false)
 const [showTip,tip]=useState(false),[visible,show]=useState(false)
 const idle=status==='idle',live=status==='listening',ending=status==='ending',busy=status==='download'
 const panel=idle&&!!setup
 useLayoutEffect(()=>{
  const card=anchor.current.closest('[data-composer-card]')
  if(!card)return
  const observer=new ResizeObserver(([entry])=>compact(entry.contentRect.width<640))
  observer.observe(card)
  return ()=>observer.disconnect()
 },[])
 useLayoutEffect(()=>{
  delay(false);tip(false)
  if(status!=='starting')return
  const t=setTimeout(()=>delay(true),220)
  return ()=>clearTimeout(t)
 },[status])
 useLayoutEffect(()=>{
  show(!!error)
  if(!error)return
  const t=setTimeout(()=>show(false),3000)
  return ()=>clearTimeout(t)
 },[error,status])
 const stage=live?(small?'听写中':'正在听写'):ending?(small?'整理中':'正在整理'):busy?Math.floor(100*(setup?.progress??0))+'%':!idle&&slow?(small?'加载中':'正在加载'):''
 const label=idle?'开始听写':live?'停止听写':ending?'正在整理':busy?'取消下载':'取消准备'
 const description=idle?[label,shortcut,error,privacy].filter(Boolean).join(' · '):live?'停止听写 · Esc 取消':ending?'麦克风已关闭 · 正在整理':busy?'Esc 取消下载':'麦克风未开启 · Esc 取消'
 const message=panel||busy?error:visible&&error?error:disclosure|| (showTip?description:'')
 return h(Fragment,null,
  h('button',{type:'button',id:'dictation',className:'ds-mic',ref:anchor,'data-state':status,'data-active':!idle&&!busy?'':undefined,
    'aria-label':label,'aria-description':description,disabled:locked||ending,
    onPointerEnter:()=>tip(true),onPointerLeave:()=>tip(false),onFocus:()=>tip(true),onBlur:()=>tip(false),
    onMouseDown:e=>e.preventDefault(),onClick:panel?dismiss:toggle},
   h('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round','aria-hidden':true,className:!idle&&!live?'ds-spin':undefined},
    idle?h('path',{d:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6'}):live?h('rect',{x:5,y:5,width:14,height:14,rx:2,fill:'currentColor'}):h('path',{d:'M21 12a9 9 0 1 1-9-9'})),
   stage),
  h('span',{className:'ds-sr',role:'status'},idle?'':ending?'麦克风已关闭，正在整理':stage),
  message?h(Popup,{anchor,panel,dismiss},message,
    busy&&h('progress',{value:setup?.progress??0,max:1}),
    panel&&h('button',{type:'button',disabled:locked,onClick:download},'开始下载')):null)
}
