/** Browser resamples the MediaStreamSource to the context clock before the worklet. */
function install(){
 class Frames extends AudioWorkletProcessor {
  pcm=new Int16Array(160)
  used=0
  closed=false
  constructor(){
   super()
   this.port.onmessage=()=>{
    this.closed=true
    if(this.used)this.port.postMessage(this.pcm.slice(0,this.used))
    this.port.postMessage(null)
   }
  }
  process(inputs){
   if(this.closed)return false
   const mono=inputs[0]?.[0]
   if(mono)for(const n of mono){
    this.pcm[this.used++]=Math.round(Math.max(-32768,Math.min(32767,n*32768)))
    if(this.used===160){this.port.postMessage(this.pcm);this.used=0}
   }
   return true
  }
 }
 registerProcessor('dsh-pcm',Frames)
}

export async function capture(signal,send,fail,meter,waiting=()=>{}){
 const audio=new AudioContext({sampleRate:16000})
 let input,node,timer,closed=false,stopping=false
 const release=()=>{
  if(closed)return
  closed=true
  clearTimeout(timer)
  input?.getTracks().forEach(t=>t.stop())
  node?.disconnect()
  node?.port.close()
  void audio.close().catch(()=>{})
 }
 signal.addEventListener('abort',release,{once:true})
 try{
  const url=URL.createObjectURL(new Blob(['('+install.toString()+')()'],{type:'text/javascript'}))
  try{await audio.audioWorklet.addModule(url)}finally{URL.revokeObjectURL(url)}
  signal.throwIfAborted()
  waiting()
  input=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
  if(closed){input.getTracks().forEach(t=>t.stop());signal.throwIfAborted()}
  input.getAudioTracks()[0].onended=()=>{if(!closed&&!stopping)fail('error.micDisconnected')}
  node=new AudioWorkletNode(audio,'dsh-pcm',{channelCountMode:'explicit',channelCount:1})
  node.onprocessorerror=()=>fail('error.capture')
  let sum=0,samples=0
  node.port.onmessage=({data})=>{
   if(closed)return
   try{
    if(data===null){release();send(null)}
    else {
     send(btoa(String.fromCharCode(...new Uint8Array(data.buffer))))
     if(stopping||closed)return
     for(const n of data)sum+=n*n
     samples+=data.length
     if(samples>=960){
      const rms=Math.sqrt(sum/samples)/32768
      const level=Math.max(0,Math.min(1,(20*Math.log10(rms)+58)/46))
      meter.level=Math.max(level,meter.level*.68)
      meter.updated=performance.now()
      sum=samples=0
     }
    }
   }catch{fail('error.transmission')}
  }
  const source=audio.createMediaStreamSource(input)
  source.connect(node).connect(audio.destination)
  await audio.resume()
  signal.throwIfAborted()
  return ()=>{
   stopping=true
   source.disconnect()
   input.getTracks().forEach(t=>t.stop())
   node.port.postMessage('flush')
   timer=setTimeout(()=>fail('error.captureTimeout'),1500)
  }
 }catch(e){release();throw e}
}
