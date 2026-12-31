import {createElement as h,useState,useLayoutEffect} from 'react'
import {id,tiers} from '../contract'

const key=id+':polishTier'
const names=['mode.light','mode.medium','mode.heavy']
const hints=['hint.light','hint.medium','hint.heavy']
export function readTier(){
 try{
  const value=localStorage.getItem(key)
  if(tiers.includes(value))return value
 }catch{}
 return 'medium'
}

export function registerPolish(ctx,t){
 function Settings(){
  const [tier,setTier]=useState(readTier)
  const [failed,setFailed]=useState(false)
  useLayoutEffect(()=>{
   const sync=e=>{if(e.key===key||e.key===null){setTier(readTier());setFailed(false)}}
   window.addEventListener('storage',sync)
   return ()=>window.removeEventListener('storage',sync)
  },[])
  function choose(next){
   try{
    localStorage.setItem(key,next)
    if(localStorage.getItem(key)!==next)throw Error()
    setTier(next);setFailed(false)
   }catch{setFailed(true)}
  }
  return h('fieldset',{style:{border:0,padding:0,margin:0,minWidth:0}},
   h('legend',{style:{fontWeight:600,padding:0}},t('mode.polish')),
   h('p',{style:{margin:'6px 0 14px',opacity:.75}},t('hint.polish')),
   ...tiers.map((value,i)=>h('label',{key:value,style:{display:'flex',gap:10,padding:'10px 12px',marginBottom:8,cursor:'pointer',borderRadius:8,border:'1px solid '+(tier===value?'currentColor':'color-mix(in srgb, currentColor 15%, transparent)')}},
    h('input',{type:'radio',name:key,value,checked:tier===value,onChange:()=>choose(value),style:{margin:0}}),
    h('span',null,h('strong',null,t(names[i])),h('span',{style:{display:'block',marginTop:3,opacity:.75}},t(hints[i]))))),
   failed&&h('p',{role:'alert'},t('error.polishSave')))
 }
 ctx.effect(()=>ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:id,locale:id},Settings)))
}
