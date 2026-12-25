// Own the single writable draft until an outcome wins. No component state in
// this object: a late stream callback must see cancellation immediately.
export class Session {
 controller=new AbortController()
 signal=this.controller.signal
 meter={level:0,updated:0,started:0}
 revision=0
 raw=''
 stopping=false
 stop=null
 constructor(render,release){
  this.render=render
  this.release=release
  this.timeout=setTimeout(()=>this.finish(false,'本地识别启动超时'),90000)
 }
 listening(stop){
  if(this.signal.aborted)return
  this.stop=stop
  this.meter.started=performance.now()
  clearTimeout(this.timeout)
  this.render('listening')
 }
 stopRecording(budget){
  if(this.signal.aborted||this.stopping)return
  if(!this.stop)return this.finish()
  this.stopping=true
  const stoppingAt=Date.now()
  this.render('draining')
  this.timeout=setTimeout(()=>this.interrupt('识别收尾超时'),budget)
  try{
   this.stop()
   this.stream.send({stoppingAt})
  }catch{this.interrupt()}
 }
 accept(e){
  if(this.signal.aborted||this.decided)return
  if(e.type==='polishing'){
   if(!this.stopping||this.raw)throw Error('整理状态异常')
   this.raw=e.raw
   this.render('polishing')
   return
  }
  if(e.type==='done')return this.finish(true,'未听到语音')
  if(e.rev<=this.revision)return
  this.revision=e.rev
  if(e.type==='partial'&&!this.raw)this.draft.updatePartial(e)
  if(e.type==='commit'){
   if(!this.stopping)throw Error('听写结果异常')
   this.commit(e.text,e.reason==='fallback'?'未整理，已保留原转写':'')
  }
 }
 useOriginal(){
  if(!this.raw||this.signal.aborted)return
  // The Host may already have sent its result. Never wait for an acknowledgement.
  const text=this.raw
  this.commit(text,'',true)
 }
 commit(text,message,original=false){
  if(this.signal.aborted||this.decided)return
  this.decided=true
  if(original){
   try{this.stream.send({useOriginal:true})}catch{}
  }
  try{this.draft.commitAll({text})}
  catch{message='草稿已变化，已停止听写'}
  this.finish(false,message)
 }
 interrupt(message='听写中断'){
  if(this.signal.aborted)return
  if(this.raw)return this.commit(this.raw,'未整理，已保留原转写')
  this.finish(false,this.draft?.hasText?message+'，已保留已显示的文字':message)
 }
 finish(undo=false,message='',unmount=false){
  if(this.signal.aborted)return
  clearTimeout(this.timeout)
  this.raw=''
  this.controller.abort()
  try{this.stream?.dispose()}catch{}
  try{this.draft?.close(undo)}catch{message='已保留手动修改'}
  this.release(message,unmount)
 }
}
