import {DictationError} from './errors.mjs'

// The worker acknowledges every five 10 ms frames. Keep the negotiated
// in-flight limit independent of the local queue for scheduling stalls.
export function audioSender(stream,limit,signal,onOverflow){
 if(!Number.isInteger(limit)||limit<5||limit>90)throw new DictationError('error.window')
 const pending=[]
 let sent=0,ack=0,closing=false,ended=false
 signal.addEventListener('abort',()=>{pending.length=0;ended=true},{once:true})
 function pump(){
  while(!ended&&sent-ack<limit&&pending.length){
   stream.send({seq:++sent,pcm:pending.shift()})
  }
  // The final short group may never get an ack. End after sending it.
  if(!ended&&closing&&!pending.length){
   ended=true
   stream.end()
  }
 }
 return {
  push(pcm){
   if(ended||closing)return
   if(pcm===null)closing=true
   else if(pending.length>=500){
    pending.length=0
    ended=true
    onOverflow()
    return
   }else pending.push(pcm)
   pump()
  },
  acknowledge(seq){
   if(ended||seq<=ack)return
   if(!Number.isInteger(seq)||seq>sent)throw new DictationError('error.ack')
   ack=seq
   pump()
  }
 }
}
