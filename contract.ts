import {z} from 'zod'
import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info'
export const id='dsh-voice-input-together'
export const tiers=['light','medium','heavy'] as const
function codec(name,schema){
  return {mode:'strict',typeSymbol:id+'#'+name,create:()=>schema}
}
// Both ends run on this device. Budget starts at the user's stop action.
export const protocol=6
export const stopBudget=15000
export const writeReserve=3000
const arg=codec('sessionId',z.string().min(1).max(256))
const token=codec('ticket',z.string().uuid())
const route=z.object({provider:z.string().min(1).max(256),model:z.string().min(1).max(256)})
export const remote=createTypertRemoteInfo({package:id,methods:{
  'dictation/listen':{
    service:'localDictation',mode:'stream',invocation:{kind:'direct'},
    parameters:[{name:'sessionId',source:'json',codec:arg,strictCodec:arg},{name:'ticket',source:'json',codec:token,strictCodec:token}],
    cancellation:{parameter:'signal'},
    uplink:{codec:codec('frame',z.union([
      z.object({stoppingAt:z.number().int().positive()}),
      z.object({audioEnd:z.literal(true)}),
      z.object({useOriginal:z.literal(true)}),
      z.object({provider:z.string().max(256),model:z.string().max(256),context:z.string().max(800),polishTier:z.enum(tiers).optional()}),z.object({seq:z.number().int().positive(),pcm:z.string().min(4).max(428)})]) )},
    result:codec('event',z.discriminatedUnion('type',[
      z.object({type:z.literal('ready'),protocol:z.number(),window:z.number(),route:route.optional(),primary:route.optional()}),
      z.object({type:z.literal('unavailable')}),
      z.object({type:z.literal('ack'),seq:z.number()}),
      z.object({type:z.literal('partial'),segment:z.number(),rev:z.number(),text:z.string()}),
      // One commit covers the entire recording, never an individual ASR segment.
      z.object({type:z.literal('polishing'),raw:z.string().min(1)}),
      z.object({type:z.literal('commit'),rev:z.number(),text:z.string().min(1),reason:z.enum(['polished','local','original','fallback'])}),
      z.object({type:z.literal('done')}),
      z.object({type:z.literal('error')})
    ]))
  }
}},z)
