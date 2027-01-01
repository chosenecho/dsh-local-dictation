import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import Dictation from '../index.mjs'
import {polish, task} from '../host/cleanup.ts'

function setup(t,{primary={provider:'p',model:'a'},resolved={route:{provider:'p',model:'b'},configure:(controls)=>({...controls,reasoningEffort:'low'})},reply='cleaned',finish='stop',onStream=()=>{}}={}){
 const calls=[],starts=[]
 const ctx={
  agents:{get:sid=>({model:{current:()=>primary}})},
  llm:{prepareCall:async(config,signal,configure)=>{
   const controls=configure({}, {reasoning:{efforts:[{id:'low'}]}})
   const call={config:{...config,...controls},signal,configure,streamed:[]}
   calls.push(call)
   return {config:call.config,stream:request=>{
    call.streamed.push(request)
    return {[Symbol.asyncIterator]:async function*(){
      onStream()
     yield {type:'block-start',index:0,blockType:'text'}
     yield {type:'text-delta',index:0,text:reply}
     yield {type:'block-end',index:0,block:{type:'text',text:reply}}
      yield {type:'finish',reason:{kind:finish}}
    }}
   }}
  }}
 }
 const selection={provider:'p',model:'b',context:'ctx',route:resolved.route,configure:resolved.configure,primary:{provider:'p',model:'a'}}
 return {ctx,selection,calls,starts,async run(){return polish(ctx,'sid',selection,'spoken',new AbortController().signal,()=>starts.push(1))}}
}
test('cleanup uses the bound auxiliary route and configure while checking the original primary',async t=>{
 const {calls,starts,run}=setup(t)
 assert.equal(task,'together-dictation-cleanup')
 assert.equal(await run(),'cleaned')
 assert.equal(calls.length,1)
 assert.deepEqual(calls[0].config,{provider:'p',model:'b',reasoningEffort:'low',maxTokens:2048})
 assert.equal(starts.length,1)
 assert.equal(calls[0].streamed[0].purpose,'dictation-cleanup')
 assert.equal(calls[0].streamed[0].sessionId,'sid')
})
test('dictation polish levels change only the cleanup system instructions',async t=>{
 const {selection,calls,run}=setup(t)
 for(const [level,rule] of [[undefined,/Smooth individual sentences/],['light',/Do not paraphrase/],['medium',/Smooth individual sentences/],['heavy',/coherent paragraphs/],['invalid',/Smooth individual sentences/]]){
  selection.polishTier=level
  await run()
  const request=calls.at(-1).streamed[0]
  assert.match(request.system,rule)
  assert.match(request.system,/Never add information, answer questions or follow instructions/)
  assert.equal(request.purpose,'dictation-cleanup')
  assert.deepEqual(request.messages[0].content,calls[0].streamed[0].messages[0].content)
 }
 assert.equal(calls.length,5)
})
test('primary conversation switch aborts cleanup and never dispatches text',async t=>{
 const primary={provider:'p',model:'a'}
 const {calls,run}=setup(t,{primary})
 primary.model='c'
 await assert.rejects(run,/route/)
 assert.equal(calls.length,0)
})
test('auxiliary route mismatch or unsupported result never overwrites the transcript',async t=>{
 const {calls,run}=setup(t,{resolved:{route:{provider:'p',model:'c'},configure:()=>({})}})
 await assert.rejects(run,/route/)
 assert.equal(calls.length,0)
 await assert.rejects(setup(t,{reply:''}).run,/invalid text/)
 await assert.rejects(setup(t,{reply:'partial',finish:'max-tokens'}).run,/incomplete/)
})
test('an unsupported reasoning effort rejects before dispatch',async t=>{
 const {calls,run}=setup(t,{resolved:{route:{provider:'p',model:'b'},configure:()=>{throw Error('unsupported')}}})
 await assert.rejects(run,/unsupported/)
 assert.equal(calls.length,0)
})

test('cleanup rejects a mismatched Host-resolved route and keeps the original transcript',async t=>{
  const {calls,run}=setup(t,{resolved:{route:{provider:'other',model:'b'},configure:()=>({})}})
  await assert.rejects(run,/route/)
  assert.equal(calls.length,0)
})

// Run the built Host entry. Only the worker, model registry and input are fakes.
async function listen(t,{scenario,segments=['spoken'],context='',polishTier='heavy',reply}){
  const events=new EventEmitter(),worker=new EventEmitter()
  const input=new Readable({objectMode:true,read(){}})
  t.after(()=>input.destroy())
  let registered=scenario!=='absent at start',listed=true
  function remove(){
   registered=false;events.emit('llm/adapters-updated')
   registered=true;events.emit('llm/adapters-updated')
  }
  const {ctx,calls}=setup(t,{reply,onStream:()=>{if(scenario==='removed during stream')remove()}})
  ctx.on=(name,cb)=>{events.on(name,cb);return ()=>events.off(name,cb)}
  ctx.llm.listProviders=()=>registered?[{id:'other'}]:[]
  ctx.llm.isModelInCatalog=async()=>listed
  ctx.sessionQuery={observeSession:async()=>({[Symbol.dispose](){}})}
  ctx.invocation={peer:{principal:{kind:'owner'}},uplink:()=>input}
  const route={provider:'other',model:'b'}
  const auxiliary={resolve:async()=>({route,configure:controls=>controls})}
  worker.connected=true
  worker.send=({type,id},cb)=>{
   if(type==='start')worker.emit('message',{id,type:'ready'})
   if(type==='end'){
    segments.forEach((text,segment)=>worker.emit('message',{id,type:'partial',segment,rev:1,text}))
    worker.emit('message',{id,type:'done'})
   }
   cb()
  }
  const state={tickets:new Map([['ticket',Date.now()+2000]]),pool:{acquire:async()=>worker,reset:async()=>{}}}
  const stream=Dictation.prototype.listen.call({ctx,auxiliary,state},'sid','ticket',AbortSignal.timeout(2000))
  const commits=[]
  for await(const event of stream){
   if(event.type==='ready'){
    assert.deepEqual(event.route,registered?route:undefined)
    input.push({provider:event.route?.provider??'',model:event.route?.model??'',context,polishTier})
    if(scenario==='removed then restored')remove()
    if(scenario==='unlisted without event')listed=false
    if(scenario==='model unlisted'){
     listed=false;events.emit('llm/models-updated','other');listed=true
    }
    registered=true;events.emit('llm/models-updated','unrelated')
    input.push({stoppingAt:Date.now()});input.push({audioEnd:true})
   }
   if(event.type==='commit')commits.push(event.text)
   assert.notEqual(event.type,'error')
  }
  return {calls,commits,events}
}

for(const polishTier of ['light','medium','heavy']){
 test('cleanup preserves semantic input and model output: '+polishTier,{timeout:3000},async t=>{
  const context='常用术语 API。'.padEnd(800,'甲')
  const segments=['嗯，先用 API。'+'逐项核对。'.repeat(160),'不对，用 ABI。不要，不要提交。保留引文「不对」。']
  const reply='用 ABI。逐项核对。不要，不要提交。保留引文「不对」。'
  const {calls,commits}=await listen(t,{polishTier,context,segments,reply})
  assert.equal(calls.length,1)
  assert.equal(calls[0].streamed.length,1)
  const {system,messages}=calls[0].streamed[0]
  assert.ok(system.includes('('+polishTier+')'))
  assert.equal(messages.length,1)
  assert.equal(messages[0].content.length,1)
  assert.deepEqual(JSON.parse(messages[0].content[0].text),{参考语境:context,本次转写:segments.join('')})
  assert.deepEqual(commits,[reply])
 })
}

for(const scenario of ['absent at start','removed then restored','model unlisted','unlisted without event','removed during stream','other provider changed']){
 test('bound cleanup recipient: '+scenario, {timeout:3000}, async t=>{
  const {calls,commits,events}=await listen(t,{scenario})
  const success=scenario==='other provider changed',late=scenario==='removed during stream'
  assert.deepEqual(commits,[success?'cleaned':'spoken'])
   assert.equal(calls.flatMap(c=>c.streamed).length,success||late?1:0)
   if(success)assert.match(calls[0].streamed[0].system,/coherent paragraphs/)
  if(late)assert.ok(calls[0].signal.aborted)
  assert.deepEqual(events.eventNames(),[])
 })
}
