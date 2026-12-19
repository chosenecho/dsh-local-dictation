import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {join,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import manifest from './model.json' with {type:'json'}
import sherpa from 'sherpa-onnx-node'
import createVAD,{VADMode,VADEvent} from '@ozymandiasthegreat/vad'

export async function loadModel(dir=process.env.DSH_DICTATION_MODELS || fileURLToPath(new URL('../models/X-ASR-zh-en/160ms/',import.meta.url))){
  for(const f of manifest.files){
    const hash=createHash(f.lfs?'sha256':'sha1')
    if(!f.lfs) hash.update('blob '+f.size+'\0')
    for await(const chunk of createReadStream(join(dir,basename(f.rfilename))))hash.update(chunk)
    if(hash.digest('hex')!==(f.lfs?.sha256??f.blobId))throw Error('模型文件校验失败')
  }
  const transducer=Object.fromEntries(['encoder','decoder','joiner'].map(k=>[k,join(dir,k+'-160ms.onnx')]))
  const recognizer=new sherpa.OnlineRecognizer({
    featConfig:{sampleRate:16000,featureDim:80},
    modelConfig:{transducer,tokens:join(dir,'tokens.txt'),numThreads:1,provider:'cpu',modelType:'zipformer2'},
    decodingMethod:'greedy_search',blankPenalty:0,enableEndpoint:1,
    rule1MinTrailingSilence:2.4,rule2MinTrailingSilence:0.8,rule3MinUtteranceLength:60
  })
  const Vad=await createVAD()
  return emit=>new Recording(recognizer,new Vad(VADMode.AGGRESSIVE,16000),emit)
}
export const padding=quiet=>quiet>=320?10240:12800
class Recording {
  quiet=0; filled=0; buffer=new Int16Array(320); segment=0; rev=0; last=''
  constructor(r,vad,emit){
    this.r=r;this.s=r.createStream();this.vad=vad;this.emit=emit
  }
  push(bytes){
    const samples=new Float32Array(bytes.length/2)
    for(let i=0;i<samples.length;i++){
      const n=bytes.readInt16LE(i*2)
      samples[i]=n/32768
      this.buffer[this.filled++]=n
      if(this.filled===320){
        this.quiet=this.vad.processFrame(this.buffer)===VADEvent.SILENCE?this.quiet+20:0
        this.filled=0
      }
    }
    this.s.acceptWaveform({samples,sampleRate:16000})
    this.drain(false)
  }
  post(type,text){
    this.emit({type,text,segment:this.segment,rev:++this.rev})
  }
  drain(end){
    while(this.r.isReady(this.s)){
      this.r.decode(this.s)
      const text=this.r.getResult(this.s).text.trim()
      if(text!==this.last){this.last=text;this.post('partial',text)}
      if(!end && this.r.isEndpoint(this.s)){
        this.commit()
        this.r.reset(this.s)
      }
    }
  }
  commit(){
    if(this.last)this.post('commit',this.last)
    this.segment++;this.last=''
  }
  finish(){
    this.s.acceptWaveform({samples:new Float32Array(padding(this.quiet)),sampleRate:16000})
    this.s.inputFinished()
    this.drain(true)
    this.commit()
    this.cancel()
  }
  cancel(){
    this.vad.destroy()
    this.buffer.fill(0)
    this.s=null
    this.emit=null
  }
}
