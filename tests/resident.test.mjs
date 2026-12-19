import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {Resident} from '../host/resident.mjs'
import {setTimeout as sleep} from 'node:timers/promises'

const url=new URL('../host/worker.mjs',import.meta.url)
async function exchange(pool,child,type,id,reply){
 const start=performance.now()
 const pending=pool.wait(child,reply,5000,id)
 child.send({type,id})
 await pending
 return performance.now()-start
}
test('shared preload, reset, crash budget and shutdown',async t=>{
 const pool=new Resident(url)
 t.after(()=>pool.dispose())
 const start=performance.now()
 const warm=pool.warm()
 const ctrl=new AbortController()
 const request=pool.acquire(ctrl.signal)
 ctrl.abort()
 await assert.rejects(request,{name:'AbortError'})
 assert.equal(pool.warm(),warm)
 const child=await warm
 console.log('load ms',performance.now()-start)
 const times=[]
 for(let id=1;id<=20;id++){
  times.push(await exchange(pool,child,'start',id,'ready'))
  if(id%2)await pool.reset(child,id)
  else await exchange(pool,child,'end',id,'done')
  assert.equal(pool.child,child)
 }
 console.log('create stream ms',times.sort((a,b)=>a-b))
 const exited=once(child,'exit')
 child.kill()
 await exited
 assert.ok(pool.loading)
 const replacement=await pool.loading
 assert.notEqual(replacement.pid,child.pid)
 await exchange(pool,replacement,'start',21,'ready')
 const crashed=once(replacement,'exit')
 replacement.kill()
 await crashed
 await sleep(250)
 assert.equal(pool.child,null)
 assert.equal(pool.loading,null)
 const onDemand=await pool.warm()
 const stopped=once(onDemand,'exit')
 pool.dispose()
 await stopped
 assert.equal(pool.child,null)
 await assert.rejects(pool.warm(),/disposed/)
})
test('dispose during preload',async()=>{
 const pool=new Resident(url)
 const pending=pool.warm()
 const exited=once(pool.child,'exit')
 pool.dispose()
 await assert.rejects(pending)
 await exited
 assert.equal(pool.child,null)
})
