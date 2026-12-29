import test from 'node:test'
import assert from 'node:assert/strict'
import {Session} from '../client/session.mjs'

function recording(t){
 const events=[]
 const r=new Session(s=>events.push(s),msg=>events.push(msg))
 t.after(()=>r.finish())
 r.draft={
  hasText:true,commitAll:e=>events.push(e.text),
  updatePartial:e=>events.push(e.text),close:undo=>events.push(undo?'undo':'keep')
 }
 r.stream={send:f=>events.push(Object.keys(f)[0]),dispose(){}}
 r.listening(()=>events.push('off'))
 r.stopRecording(15000)
 r.stopRecording(15000)
 r.accept({type:'partial',rev:2,text:'尾字'})
 r.accept({type:'partial',rev:1,text:'旧字'})
 assert.deepEqual(events.splice(0),['listening','draining','off','stoppingAt','尾字'])
 return {r,events}
}
const polishing={type:'polishing',raw:'整段含尾字'}
const reply={type:'commit',rev:3,text:'整理稿',reason:'polished'}
test('原文已选，忽略重复点击、迟到响应及结束事件',t=>{
 const {r,events}=recording(t)
 r.useOriginal()
 r.accept(polishing)
 r.useOriginal()
 r.useOriginal()
 r.accept(reply)
 r.accept({type:'done'})
 assert.deepEqual(events,['polishing','useOriginal','整段含尾字','keep',''])
})
test('整理已定稿，迟到点击与 Esc 都无效',t=>{
 const {r,events}=recording(t)
 r.accept(polishing)
 r.accept(reply)
 r.useOriginal()
 r.finish(true)
 assert.deepEqual(events,['polishing','整理稿','keep',''])
})
test('仅转写不进入整理，空录恢复选区',t=>{
 const {r,events}=recording(t)
 r.accept({...reply,text:'原文',reason:'local'})
 assert.deepEqual(events,['原文','keep',''])
 const empty=recording(t)
 empty.r.draft.hasText=false
 empty.r.accept({type:'done'})
 assert.deepEqual(empty.events,['undo','notice.noSpeech'])
})
test('整理时中断使用完整原文，Esc 与手动接管分别撤回和保留',t=>{
 for(const [action,expected] of [
  [r=>r.interrupt(),['整段含尾字','keep','notice.original']],
  [r=>r.finish(true),['undo','']],
  [r=>r.finish(),['keep','']]
 ]){
  const {r,events}=recording(t)
  r.accept(polishing)
  action(r)
  r.accept(reply)
  assert.deepEqual(events,['polishing',...expected])
 }
})

test('an interruption keeps the original reason when visible text survives',t=>{
 const {r,events}=recording(t)
 r.interrupt('error.micDisconnected')
 assert.deepEqual(events,['keep',{key:'notice.kept',reason:'error.micDisconnected'}])
})

test('进入整理时记录单调时钟起点，供返回原会话继续计算使用原文等待',t=>{
 const {r,events}=recording(t)
 const before=performance.now()
 r.accept(polishing)
 assert.ok(r.polishingAt>=before&&r.polishingAt<=performance.now())
 assert.deepEqual(events,['polishing'])
})
