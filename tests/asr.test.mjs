import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadModel,padding} from '../host/asr.mjs'

test('自适应收尾边界',()=>{
 assert.equal(padding(300),12800)
 assert.equal(padding(320),10240)
 assert.equal(padding(500),10240)
})
test('原始模型持续解码，停顿分段，末帧不丢失',async()=>{
 const create=await loadModel()
 const audio=readFileSync('research/fixtures/dictation-zh-canonical.wav').subarray(44)
 const frames=Buffer.concat([audio,Buffer.alloc(16000*2*3),audio])
 const updates=[]
 const recording=create(e=>updates.push(e))
 for(let i=0;i<frames.length;i+=320)recording.push(frames.subarray(i,i+320))
 recording.finish()
 const finals=updates.filter(e=>e.type==='commit')
 assert.equal(finals.length,2)
 for(const e of finals){
  assert.ok(e.text.includes('语音输入插件')&&e.text.endsWith('问题'))
  assert.ok(updates.filter(f=>f.type==='partial'&&f.segment===e.segment).length>10)
 }
 assert.equal(new Set(finals.map(e=>e.segment)).size,2)
 assert.ok(updates.every((e,i)=>e.rev===i+1))
})
