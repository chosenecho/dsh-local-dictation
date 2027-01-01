import {DictationError} from './errors.mjs'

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
  this.timeout=setTimeout(()=>this.finish(false,'error.startTimeout'),90000)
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
  this.timeout=setTimeout(()=>this.interrupt('error.finishTimeout'),budget)
  try{
   this.stop()
   this.stream.send({stoppingAt})
  }catch{this.interrupt()}
 }
 accept(e){
  if(this.signal.aborted||this.decided)return
  if(e.type==='polishing'){
   if(!this.stopping||this.raw)throw new DictationError('error.editState')
   this.polishingAt=performance.now()
   this.raw=e.raw
   this.render('polishing')
   return
  }
  if(e.type==='done')return this.finish(true,'notice.noSpeech')
  if(e.rev<=this.revision)return
  this.revision=e.rev
  if(e.type==='partial'&&!this.raw)this.draft.updatePartial(e)
  if(e.type==='commit'){
   if(!this.stopping)throw new DictationError('error.result')
   this.commit(e.text,e.reason==='fallback'?'notice.original':'',false,e.reason==='polished')
  }
 }
 useOriginal(){
  if(!this.raw||this.signal.aborted)return
  // The Host may already have sent its result. Never wait for an acknowledgement.
  const text=this.raw
  this.commit(text,'',true)
 }
 commit(text,message,original=false,polished=false){
  if(this.signal.aborted||this.decided)return
  this.decided=true
  if(original){
   try{this.stream.send({useOriginal:true})}catch{}
  }
  try{this.recovery=this.draft.commitAll({text,raw:polished?this.raw:''})}
  catch{message='error.draftChanged'}
  this.finish(false,message)
 }
 get restoreOnInterrupt(){
  return !this.raw&&this.draft?.emptySelectionRevision===true
 }
 interrupt(message='error.interrupted'){
  if(this.signal.aborted)return
  if(this.raw)return this.commit(this.raw,'notice.original')
  if(this.restoreOnInterrupt)return this.finish(true,message)
  this.finish(false,this.draft?.hasText?{key:'notice.kept',reason:message}:message)
 }
 finish(undo=false,message='',unmount=false){
  if(this.signal.aborted)return
  clearTimeout(this.timeout)
  this.raw=''
  this.controller.abort()
  try{this.stream?.dispose()}catch{}
  try{this.draft?.close(undo)}catch{message='notice.manual'}
  this.release(message,unmount,this.recovery)
  this.recovery=null
 }
}
