import {loadModel} from './asr.mjs'
process.on('disconnect',()=>process.exit())
const create=await loadModel()
let recording,id
process.on('message',msg=>{
  if(msg.type==='start'){
    if(recording)throw Error('recording still active')
    id=msg.id
    recording=create(e=>process.send({...e,id}))
    process.send({type:'ready',id})
  }else if(msg.id!==id)return
  else if(msg.type==='reset'){
    recording?.cancel()
    recording=null
    process.send({type:'reset',id})
  }else if(msg.type==='end'){
    recording.finish()
    recording=null
    process.send({type:'done',id})
  }else if(recording){
    recording.push(Buffer.from(msg.pcm,'base64'))
    if(msg.seq%5===0)process.send({type:'ack',id,seq:msg.seq})
  }
})
process.send({type:'loaded'})
