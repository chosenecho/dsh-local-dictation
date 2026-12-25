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

export function makeDraft(editor,actions,span=actions.captureInsertion()){
 if(span.draftRev!==actions.captureInsertion().draftRev)throw Error('草稿已变化，请重新开始听写')
 const {start,end}=span
 const initial=projection(editor).text
 const original=initial.slice(start,end)
 if(end>initial.length||original.includes('\ufffc')||original.includes('\n'))throw Error('当前选区不支持听写')
 if(!CSS.highlights||!window.Highlight)throw Error('当前浏览器不支持淡显')
 const parts=new Map<number,string>()
 let expected=initial,revision=span.draftRev,dirty=false,closed=false
 let length=0,committed=false
 const key='dsh-dictation-'+crypto.randomUUID()
 const style=document.createElement('style')
 style.textContent='::highlight('+key+'){color:color-mix(in srgb,var(--dsw-alias-label-primary,currentColor) 60%,transparent)}'
 document.head.append(style)
 function paint(){
  CSS.highlights.delete(key)
  if(closed||committed||!length)return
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
  if(closed||!editor.isConnected||actions.captureInsertion().draftRev!==revision||projection(editor).text!==expected)
   throw Error('草稿已变化，已停止听写')
 }
 function write(text,from,to){
  checkRange()
  if(!actions.insertText(text,{start:from,end:to,draftRev:revision}))throw Error('无法更新当前选区')
  dirty=true
  expected=expected.slice(0,from)+text+expected.slice(to)
  revision=actions.captureInsertion().draftRev
 }
 return {
  get hasText(){return length>0},
  nearby:initial.slice(Math.max(0,start-100),start)+'｜'+initial.slice(end,end+100),
  updatePartial({segment,text}){
   if(closed||committed)return
   const prev=parts.get(segment)??''
   if(text===prev)return
   let from=start
   for(const [id,part] of parts)if(id<segment)from+=part.length
   write(text,from,dirty?from+prev.length:end)
   parts.set(segment,text)
   length+=text.length-prev.length
   // A synchronous editor update already queued a mutation. Paint it once.
   observer.takeRecords()
   paint()
  },
  commitAll({text}){
   if(closed||committed)return
   const oldEnd=dirty?start+length:end
   if(expected.slice(start,oldEnd)===text)checkRange()
   else write(text,start,oldEnd)
   length=text.length
   committed=true
   parts.clear()
   paint()
  },
  close(undo){
   try{
    if(undo&&dirty)write(original,start,start+length)
    if(undo&&original){
     checkRange()
     const restore=()=>{
      if(!editor.isConnected||actions.captureInsertion().draftRev!==revision)return
      const {text,leaves}=projection(editor)
      if(text!==initial)return
      const first=leaves.find(({node,at})=>at<=start&&start<at+node.length)
      const last=leaves.find(({node,at})=>at<end&&end<=at+node.length)
      if(first&&last)window.getSelection()?.setBaseAndExtent(first.node,start-first.at,last.node,end-last.at)
     }
     queueMicrotask(restore)
    }
   }
   finally{closed=true;observer.disconnect();CSS.highlights.delete(key);style.remove()}
  }
 }
}
