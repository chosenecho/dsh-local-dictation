import {missing,download,hasPartial} from './setup'
import {bindAuxiliary,current as currentPrimary,listed,polish} from './cleanup'
import {Resident} from './resident.mjs'
import {randomUUID} from 'node:crypto'
import {Readable} from 'node:stream'
import {Remote,TypertRemoteService} from '@deepseek-ai/dsh-typert-protocol'
import {remote,id,protocol,stopBudget,writeReserve} from '../contract'

export default class Dictation extends TypertRemoteService {
  static inject=['typert','webServer','sessionQuery','agents','llm','agentDefaultModel']
  state={pool:new Resident(new URL('./host/worker.mjs',import.meta.url)),busy:false,tickets:new Map()}
  auxiliary=null
  constructor(ctx){
    super(ctx,'localDictation',{namespace:'dictation'})
    this.auxiliary=bindAuxiliary(ctx)
    const state=this.state
    ctx.effect(()=>ctx.typert.register({package:id,face:'host',schemas:[],invocations:remote.descriptors,model:{objects:[],events:[],services:[]}}))
    const preload=async()=>{
      if(!await missing())await state.pool.warm()
    }
    const schedule=()=>preload().catch(()=>{if(!state.pool.disposed)state.repair=true})
    schedule()
    // HTTP and Typert must terminate at the same DSH process. No audio on HTTP.
    ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/dictation/local',auth:'required',handler:async(req,res,peer)=>{
      const {localAddress,remoteAddress,localPort}=req.socket
      const local=localAddress==='127.0.0.1' && remoteAddress===localAddress
      // Desktop checks renderer origin, strips Origin/Sec-Fetch-Site, then injects its private cookie.
      const h=req.headers
      const desktopHost=/[\\/]dsh-desktop-host[\\/]lib[\\/]index\.js$/.test(process.argv[1]??'') && process.connected
      const allowed=desktopHost
        ? h['x-dictation-client']==='desktop' && !h.origin && !!h.cookie
        : h['x-dictation-client']==='web' && h.origin==='http://127.0.0.1:'+localPort && h['sec-fetch-site']==='same-origin'
      if(!local || !allowed || peer?.principal.kind!=='owner'||req.method!=='POST'||
        h.host!=='127.0.0.1:'+localPort||h.forwarded||h['x-forwarded-for'])return res.writeHead(403).end()
      if(state.busy||state.downloading)return res.writeHead(409).end()
      const action=h['x-dictation-model']
      if(action==='download'){
        const ctrl=state.downloading=new AbortController()
        res.once('close',()=>ctrl.abort())
        try{await download(res,ctrl.signal);schedule()}
        catch{if(!res.destroyed)res.write('{"failed":true}\n')}
        finally{state.downloading=null;res.end()}
        return
      }
      const bytes=await missing(state.repair)
      if(bytes){
       const headers={'X-Dictation-Resume':await hasPartial()?'1':'0','Cache-Control':'no-store'}
       const sid=new URL(req.url??'/dictation/local','http://127.0.0.1').searchParams.get('sessionId')
       if(sid){
        const ctrl=new AbortController()
        res.once('close',()=>ctrl.abort())
        try{
          const {route}=await resolveRoute(ctx,sid,this.auxiliary,ctrl.signal)
          if(route&&await listed(ctx.llm,route,AbortSignal.any([ctrl.signal,AbortSignal.timeout(12000)])))
            headers['X-Dictation-Route']=encodeURIComponent(JSON.stringify(route))
        }catch{}
       }
       return res.writeHead(428,headers).end(String(bytes))
      }
      state.repair=false
      for(const [key,until] of state.tickets)if(until<Date.now())state.tickets.delete(key)
      if(state.tickets.size>=16)return res.writeHead(429).end()
      const ticket=randomUUID()
      state.tickets.set(ticket,Date.now()+10000)
      res.writeHead(200,{'Cache-Control':'no-store'}).end(ticket)
    }}))
    ctx.on('dispose',()=>{state.pool.dispose();state.tickets.clear();state.downloading?.abort()})
  }

  @Remote({mode:'stream',resources:{session:(sessionId)=>sessionId}})
  listen(sessionId,ticket,signal){
    const inv=this.ctx.invocation
    const state=this.state
    if(inv.peer.principal.kind!=='owner'||!(state.tickets.get(ticket)>Date.now())||state.busy||state.downloading)throw Error('无法启动本机听写')
    state.tickets.delete(ticket)
    return listen(this.ctx,state,inv,sessionId,signal,this.auxiliary)
  }
}
async function resolveRoute(ctx,sid,auxiliary,signal){
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(12000)])
 let primary
 try{
  const active=await currentPrimary(ctx,sid,deadline)
  deadline.throwIfAborted()
  if(!active?.model||!active.provider)return {}
  primary={provider:active.provider,model:active.model}
  const {route,configure}=await auxiliary.resolve(primary,deadline)
  deadline.throwIfAborted()
  if(route?.provider&&route.model&&typeof configure==='function')return {primary,route:{provider:route.provider,model:route.model},configure}
 }catch{signal.throwIfAborted()}
 return {primary}
}
async function* listen(ctx,state,inv,sid,signal,auxiliary){
  if(state.busy)throw Error('正在听写')
  state.busy=true
  const id=randomUUID()
  const queue=new Readable({objectMode:true,read(){}})
  let worker,started=false,complete=false,ended=false,seq=0,consumed=0
  let selection,cleanupSelection,drained=false,deadline,revision=0
  const segments=new Map<number,{rev:number,text:string}>()
  const cleanup=new AbortController()
  const cleanupSignal=AbortSignal.any([signal,cleanup.signal])
  const unsubscribe=[],checks=new Set<Promise<void>>()
  let ready=false
  let routeAvailable=false,cutoff=Infinity,audioEnded=false,finalized=false,raw=''
  const active=()=>!ended&&!finalized&&!signal.aborted&&!queue.destroyed
  const stop=()=>{if(!ended)queue.push(null)}
  function publish(e){
    if(!active())return
    if(e.type==='done'||e.type==='error')finalized=true
    queue.push(e)
  }
  const failed=()=>publish({type:'error'})
  function finalize(result?:string,original=false){
    if(!active()||!drained)return
    clearTimeout(deadline)
    if(raw){
      const fallback=!result||!routeAvailable||performance.now()>=cutoff
      const reason=original?'original':!selection.model?'local':fallback?'fallback':'polished'
      publish({type:'commit',rev:++revision,text:fallback?raw:result,reason})
    }
    publish({type:'done'})
  }
  function fallback(){
    // Expiring the text budget must never interrupt the local ASR tail.
    if(!active()||!drained)return
    cleanup.abort()
    finalize()
  }
  function invalidate(){
    if(!active()||cleanupSignal.aborted)return
    routeAvailable=false
    cleanup.abort()
    if(ready)publish({type:'unavailable'})
    else delete cleanupSelection.route
    if(drained)finalize()
  }
  function checkCatalog(){
    if(cleanupSignal.aborted)return
    const {route}=cleanupSelection
    try{
      if(!ctx.llm.listProviders().some(p=>p.id===route.provider))return invalidate()
    }catch{return invalidate()}
    const deadline=AbortSignal.any([cleanupSignal,AbortSignal.timeout(12000)])
    const pending=listed(ctx.llm,route,deadline).then(ok=>{if(!ok)invalidate()},invalidate)
    checks.add(pending)
    void pending.finally(()=>checks.delete(pending))
  }
  async function waitForCatalog(){
    while(checks.size&&!cleanupSignal.aborted)await Promise.all(checks)
  }
  function startClosing(stoppingAt){
    if(cutoff!==Infinity)return
    const now=Date.now()
    const remaining=Math.min(now,stoppingAt)+stopBudget-writeReserve-now
    cutoff=performance.now()+remaining
    if(remaining>0)deadline=setTimeout(fallback,remaining)
  }
  function updateSegment({segment,rev,text}){
    const prev=segments.get(segment)
    if(prev&&rev<=prev.rev)return
    // Keep even an empty revision so an older hypothesis cannot reappear.
    segments.set(segment,{rev,text})
    if(text!==(prev?.text??''))publish({type:'partial',segment,rev:++revision,text})
  }
  function finishRecording(){
    if(!audioEnded||cutoff===Infinity)return failed()
    drained=true
    raw=[...segments.keys()].sort((a,b)=>a-b).map(k=>segments.get(k)!.text).join('')
    segments.clear()
    if(!raw.trim())raw=''
    if(!raw||!routeAvailable||performance.now()>=cutoff)return finalize()
    // Catch catalog changes even if the provider has not emitted its update yet.
    checkCatalog()
    if(!routeAvailable)return
    polish(ctx,sid,{...selection,...cleanupSelection,waitForCatalog},raw,cleanupSignal,()=>publish({type:'polishing',raw})).then(result=>finalize(result),()=>finalize())
  }
  const receive=e=>{
    if(e.id!==id||!active()||drained)return
    delete e.id
    if(e.type==='ack')consumed=e.seq
    if(e.type==='ready'){
      ready=true
      e.protocol=protocol
      e.window=Math.min(90,Math.floor((inv.uplinkWindow?.maxBytes??65536)/(480+(inv.uplinkWindow?.frameOverheadBytes??0))))
      if(cleanupSelection.route)e.route=cleanupSelection.route
      if(cleanupSelection.primary)e.primary=cleanupSelection.primary
    }
    // Both worker events describe a local segment; only worker.done ends ASR.
    if(e.type==='partial'||e.type==='commit')return updateSegment(e)
    if(e.type==='done')return finishRecording()
    publish(e)
  }
  try{
    const lease=await ctx.sessionQuery.observeSession(sid,{projectionMode:'none',signal})
    lease[Symbol.dispose]()
    signal.throwIfAborted()
    cleanupSelection=await resolveRoute(ctx,sid,auxiliary,signal)
    if(cleanupSelection.route){
      const {provider}=cleanupSelection.route
      unsubscribe.push(ctx.on('llm/adapters-updated',checkCatalog))
      unsubscribe.push(ctx.on('llm/models-updated',id=>{if(id===provider)checkCatalog()}))
      checkCatalog()
      await waitForCatalog()
      signal.throwIfAborted()
    }
    try{worker=await state.pool.acquire(signal)}
    catch{
      if(!signal.aborted){state.repair=true;yield {type:'error'}}
      return
    }
    signal.throwIfAborted()
    if(!worker.connected){yield {type:'error'};return}
    signal.addEventListener('abort',stop,{once:true})
    worker.on('message',receive).on('exit',failed).on('error',failed)
    const send=m=>worker.send({...m,id},err=>{if(err)failed()})
    send({type:'start'})
    started=true
    const input=inv.uplink()
    async function pump(){
      let short=false
      for await(const frame of input){
        if(!active())return
        if(!selection){
          if(!('context' in frame))throw Error('缺少模型信息')
          selection=frame
          const route=cleanupSelection.route
          if(frame.provider!==(route?.provider??'')||frame.model!==(route?.model??''))throw Error('route mismatch')
          routeAvailable=!!route&&!cleanupSignal.aborted
          continue
        }
        if('stoppingAt' in frame){
          startClosing(frame.stoppingAt)
          continue
        }
        if('useOriginal' in frame){
          if(!drained||!raw)throw Error('transcript unavailable')
          cleanup.abort()
          finalize(undefined,true)
          continue
        }
        if(audioEnded)throw Error('audio already closed')
        if('audioEnd' in frame){
          if(cutoff===Infinity)throw Error('missing stop')
          audioEnded=true
          send({type:'end'})
          continue
        }
        const pcm=Buffer.from(frame.pcm,'base64')
        if(short||++seq!==frame.seq||seq-consumed>100||!pcm.length||pcm.length%2||pcm.length>320||pcm.toString('base64')!==frame.pcm)throw Error('无效音频帧')
        short=pcm.length<320
        send(frame)
      }
      if(!ended&&!signal.aborted&&!audioEnded)failed()
    }
    for await(const e of queue){
      if(signal.aborted)break
      if(e.type==='ready')void pump().catch(failed)
      complete=e.type==='done'
      yield e
      if(complete||e.type==='error')break
    }
  }finally{
    ended=true;clearTimeout(deadline);cleanup.abort();segments.clear();raw=''
    for(const off of unsubscribe)off()
    signal.removeEventListener('abort',stop)
    worker?.off('message',receive).off('exit',failed).off('error',failed)
    if(complete)state.pool.retry=true
    else if(started&&!drained)await state.pool.reset(worker,id)
    state.busy=false
  }
}
