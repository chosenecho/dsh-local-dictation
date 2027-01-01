import {DictationError} from './errors.mjs'

/** Detect offsets use UTF-16, one unit per chip, line break or block gap. */
function projection(editor){
 let text=''
 const leaves=[]
 function walk(n){
  if(n.nodeType===3){
   leaves.push({node:n,at:text.length})
   text+=n.data
  }else if(n.hasAttribute('data-lexical-decorator'))text+='\ufffc'
  else if(n.tagName==='BR'){
   if(n.nextSibling)text+='\n'
  }else n.childNodes.forEach(walk)
 }
 editor.childNodes.forEach((n,i)=>{if(i)text+='\n';walk(n)})
 return {text,leaves}
}

export function makeDraft(editor,actions,span=actions.captureInsertion(),owns=()=>true,onPending?:(value:{revision:number,controller:AbortController})=>void){
 if(span.draftRev!==actions.captureInsertion().draftRev)throw new DictationError('error.draftRestart')
 const {start,end}=span
 const initial=projection(editor).text
 const original=initial.slice(start,end)
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||end>initial.length||original.includes('\ufffc')||original.includes('\n'))throw new DictationError('error.selection')
 if(!CSS.highlights||!window.Highlight)throw new DictationError('error.highlight')
 const parts=new Map<number,string>()
 const written=new Map<number,string>()
 let expected=initial,revision=span.draftRev,dirty=false,closed=false
 let length=0,committed=false
 const key='dsh-dictation-'+crypto.randomUUID()
 // The editor may disappear while the same recording keeps receiving revisions.
 // Keep the last written length separate from the latest audio transcript.
 const originalActions=new WeakRef(actions)
 let result,undoOnReturn=false
 const transcript=()=>[...parts.keys()].sort((a,b)=>a-b).map(k=>parts.get(k)).join('')
 const style=document.createElement('style')
 style.textContent='::highlight('+key+'){color:color-mix(in srgb,var(--dsw-alias-label-primary,currentColor) 60%,transparent)}'
 document.head.append(style)
 function paint(){
  CSS.highlights.delete(key)
  if(!editor||closed||committed||!length)return
  const {text,leaves}=projection(editor)
  if(text!==expected)return
  const ranges=[]
  const right=start+length
  for(const {node,at} of leaves){
   const a=Math.max(0,start-at),b=Math.min(node.length,right-at)
   if(b<=a)continue
   const range=new Range()
   range.setStart(node,a);range.setEnd(node,b);ranges.push(range)
  }
  if(ranges.length)CSS.highlights.set(key,new Highlight(...ranges))
 }
 const observer=new MutationObserver(paint)
 observer.observe(editor,{subtree:true,childList:true,characterData:true})
 function checkRange(){
  if(closed||!owns()||!editor.isContentEditable||!editor.isConnected||actions.captureInsertion().draftRev!==revision||projection(editor).text!==expected)
   throw new DictationError('error.draftChanged')
 }
 function write(text,from,to){
  checkRange()
  if(!actions.insertText(text,{start:from,end:to,draftRev:revision}))throw new DictationError('error.write')
  dirty=true
  expected=expected.slice(0,from)+text+expected.slice(to)
  revision=actions.captureInsertion().draftRev
 }
 function unbind(){
  observer.disconnect()
  CSS.highlights.delete(key)
  style.remove()
  editor=actions=owns=onPending=null
 }
 return {
  detach:unbind,
  get detached(){return !editor},
  get transcript(){return result?.raw||result?.text||transcript()},
  attach(nextEditor,nextActions,nextOwns,pending){
   if(editor||!nextEditor||nextActions!==originalActions.deref())throw new DictationError('error.draftChanged')
   editor=nextEditor;actions=nextActions;owns=nextOwns;onPending=pending
   const ended=closed
   closed=false
   try{
    checkRange()
    if(ended&&undoOnReturn)return this.close(true)
    if(ended&&result)return this.commitAll(result)
    if(parts.size){
     const text=transcript()
     const oldEnd=dirty?start+length:end
     if((dirty||text)&&expected.slice(start,oldEnd)!==text)write(text,start,oldEnd)
     if(text)dirty=true
     length=text.length
     written.clear()
     for(const [id,part] of parts)written.set(id,part)
    }
    if(!ended){
     document.head.append(style)
     observer.observe(editor,{subtree:true,childList:true,characterData:true})
     paint()
    }
   }catch(e){unbind();throw e}
   finally{if(ended)closed=true}
  },
  valid(){try{checkRange();return true}catch{return false}},
  get hasText(){return !!this.transcript},
  // A later revision can retract every segment after replacing a selection.
  get emptySelectionRevision(){return !!original&&parts.size>0&&!this.transcript.trim()},
  nearby:initial.slice(Math.max(0,start-100),start)+'｜'+initial.slice(end,end+100),
  updatePartial({segment,text}){
   if(closed||committed)return
   const prev=parts.get(segment)??''
   if(text===prev)return
   // Keep the newest revision even if this write is refused.
   parts.set(segment,text)
   if(!editor)return
   const old=written.get(segment)??''
   let from=start
   for(const [id,part] of written)if(id<segment)from+=part.length
   write(text,from,dirty?from+old.length:end)
   written.set(segment,text)
   length+=text.length-old.length
   // A synchronous editor update already queued a mutation. Paint it once.
   observer.takeRecords()
   paint()
  },
  commitAll({text,raw}){
   if(closed||committed)return
   result={text,raw}
   if(!editor)return
   const oldEnd=dirty?start+length:end
   if(expected.slice(start,oldEnd)===text)checkRange()
   else write(text,start,oldEnd)
   length=text.length
   committed=true
   parts.clear()
   written.clear()
   paint()
   if(raw&&raw!==text)return recovery(editor,actions,owns,revision,start,text,raw)
  },
  close(undo){
   if(!editor){closed=true;undoOnReturn=undo;return}
   try{
    if(undo&&dirty)write(original,start,start+length)
    if(undo&&original){
     checkRange()
     const restore=()=>{
      if(!owns()||document.activeElement!==editor||!editor.isConnected||!editor.isContentEditable||actions.captureInsertion().draftRev!==revision)return
      const {text,leaves}=projection(editor)
      if(text!==initial)return
      const first=leaves.find(({node,at})=>at<=start&&start<at+node.length)
      const last=leaves.find(({node,at})=>at<end&&end<=at+node.length)
      if(first&&last)window.getSelection()?.setBaseAndExtent(first.node,start-first.at,last.node,end-last.at)
     }
     queueMicrotask(()=>{
      if(document.activeElement===editor)return restore()
      // An unfocused replacement can collapse the DOM selection. Setting it now
      // would move focus off the menu button. Only repair that unchanged caret.
      if(!dirty||!owns()||!editor.isConnected||actions.captureInsertion().draftRev!==revision)return
      const selection=window.getSelection()
      if(!selection?.isCollapsed||!editor.contains(selection.anchorNode))return
      const {anchorNode,anchorOffset}=selection
      const controller=new AbortController(),options={signal:controller.signal,capture:true}
      onPending?.({revision,controller})
      editor.addEventListener('pointerdown',()=>controller.abort(),options)
      editor.addEventListener('focusin',()=>{
       if(document.activeElement!==editor)return // Tab may first reach a quote's remove button.
       controller.abort()
       const current=window.getSelection()
       if(current?.isCollapsed&&current.anchorNode===anchorNode&&current.anchorOffset===anchorOffset)restore()
      },options)
     })
    }
   }
   finally{closed=true;observer.disconnect();CSS.highlights.delete(key);style.remove()}
  }
 }
}

// Retain only this round's two strings. A matching string alone cannot revive a stale revision.
function recovery(editor,actions,owns,draftRev,start,text,raw){
 let used=false
 const end=start+text.length
 function valid(){
  return !used&&owns()&&editor.isConnected&&editor.isContentEditable&&
   actions.captureInsertion().draftRev===draftRev&&projection(editor).text.slice(start,end)===text
 }
 return {editor,valid,restore(){
  if(!valid())return false
  used=true
  return actions.insertText(raw,{start,end,draftRev})
 }}
}

export function undoTranscript(event,entry){
 if(!entry||event.defaultPrevented||event.isComposing||event.keyCode===229||!event.ctrlKey||
    event.altKey||event.shiftKey||event.metaKey||event.repeat||
    !(event.code==='KeyZ'||event.key?.toLowerCase()==='z')||!entry.editor.contains(event.target))return false
 if(!entry.restore())return false
 event.preventDefault()
 event.stopImmediatePropagation()
 return true
}
