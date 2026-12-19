import {fork} from 'node:child_process'
import {addAbortListener} from 'node:events'

// One shared load per Host. Cancelling a caller never cancels that load.
export class Resident {
  constructor(url){this.url=url}
  disposed=false
  retry=true
  warm(){
    if(this.disposed)return Promise.reject(Error('disposed'))
    if(this.loading)return this.loading
    const task=this.launch()
    this.loading=task
    task.catch(()=>{if(this.loading===task)this.loading=null})
    return task
  }
  async launch(){
    const child=this.child=fork(this.url,[],{execArgv:[],silent:true,windowsHide:true})
    child.stdout.resume()
    child.stderr.resume()
    let ready=false
    const closed=()=>{
      if(this.child!==child)return
      this.child=null
      this.loading=null
      if(ready&&!this.disposed&&this.retry){
        this.retry=false
        this.warm().catch(()=>{})
      }
    }
    child.once('exit',closed)
    child.on('error',()=>{if(child.pid)child.kill();else closed()})
    await this.wait(child,'loaded',90000)
    if(this.disposed||!child.connected)throw Error('unavailable')
    ready=true
    return child
  }
  wait(child,type,ms,id){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{fail();child.kill()},ms)
      function clean(){
        clearTimeout(timer)
        child.off('message',receive).off('error',fail).off('exit',fail)
      }
      function fail(){clean();reject(Error('worker unavailable'))}
      function receive(e){
        if(e.type===type&&e.id===id){clean();resolve()}
      }
      child.on('message',receive).once('error',fail).once('exit',fail)
    })
  }
  async acquire(signal){
    signal.throwIfAborted()
    let off
    const aborted=new Promise((_,reject)=>{
      off=addAbortListener(signal,()=>reject(signal.reason))
    })
    try{return await Promise.race([this.warm(),aborted])}
    finally{off[Symbol.dispose]()}
  }
  async reset(child,id){
    if(!child?.connected||this.child!==child)return
    const done=this.wait(child,'reset',5000,id)
    child.send({type:'reset',id},err=>{if(err)child.kill()})
    await done.catch(()=>{})
  }
  dispose(){
    this.disposed=true
    this.child?.kill()
  }
}
