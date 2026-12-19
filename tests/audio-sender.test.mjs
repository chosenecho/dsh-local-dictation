import test from 'node:test'
import assert from 'node:assert/strict'
import {audioSender} from '../client/audio-sender.mjs'
function setup(limit=5){
 const ctrl=new AbortController()
 const events=[]
 const sender=audioSender({send:e=>events.push(e),end:()=>events.push('end')},limit,ctrl.signal,()=>events.push('overflow'))
 return {...sender,ctrl,events}
}
test('short stall followed by stop preserves ordered audio including short tail',()=>{
 const s=setup(10)
 for(let i=1;i<=173;i++)s.push(String(i))
 s.push(null)
 assert.equal(s.events.length,10)
 for(let i=5;i<=165;i+=5){
  s.acknowledge(i)
  s.acknowledge(i-5)
  assert.ok(s.events.length<=i+11)
 }
 assert.deepEqual(s.events,[...Array.from({length:173},(_,i)=>({seq:i+1,pcm:String(i+1)})),'end'])
})
test('cancel discards queued audio and ignores late ack',()=>{
 const s=setup()
 for(let i=0;i<150;i++)s.push('frame')
 s.ctrl.abort()
 s.acknowledge(5)
 s.push(null)
 assert.equal(s.events.length,5)
})
test('persistent overload terminates exactly once and never skips frames silently',()=>{
 const s=setup()
 for(let i=0;i<505;i++)s.push('frame')
 assert.equal(s.events.length,5)
 s.push('overflow')
 s.push('late')
 s.acknowledge(5)
 assert.equal(s.events.length,6)
 assert.equal(s.events.at(-1),'overflow')
})
