import {createHash,randomUUID} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {copyFile,mkdir,rename,rm,stat} from 'node:fs/promises'
import {homedir} from 'node:os'
import {basename,join,resolve} from 'node:path'
import manifest from './model.json' with {type:'json'}

const home=process.env.DSH_HOME?.trim()||join(homedir(),'.dsh')
const dshHome=/^~([\\/]|$)/.test(home)?join(homedir(),home.slice(1)):resolve(home)
const relative='models/X-ASR-zh-en/160ms'
const custom=process.env.DSH_DICTATION_MODELS
export const modelDir=custom||join(dshHome,'voice-input-together',relative)

export async function size(p){
 try{return (await stat(p)).size}
 catch(e){if(e.code==='ENOENT')return 0;throw e}
}
export async function valid(p,f,signal){
 if(await size(p)!==f.size)return false
 const hash=createHash(f.lfs?'sha256':'sha1')
 if(!f.lfs)hash.update('blob '+f.size+'\0')
 for await(const chunk of createReadStream(p,{signal}))hash.update(chunk)
 return hash.digest('hex')===(f.lfs?.sha256??f.blobId)
}

// Only publish verified copies. Keep the original and any valid destination.
export async function migrateModels(pluginRoot){
 if(custom)return
 for(const f of manifest.files){
  const name=basename(f.rfilename)
  const source=join(pluginRoot,relative,name),target=join(modelDir,name)
  if(await size(source)!==f.size||await valid(target,f))continue
  await mkdir(modelDir,{recursive:true})
  const tmp=target+'.'+randomUUID()+'.tmp'
  try{
   await copyFile(source,tmp)
   if(await valid(tmp,f))await rename(tmp,target)
  }finally{await rm(tmp,{force:true})}
 }
}
