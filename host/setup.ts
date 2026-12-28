import {mkdir,open,rename,unlink} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import manifest from './model.json' with {type:'json'}
import {migrateModels,modelDir as dir,size,valid} from './model-store.mjs'

const path=f=>join(dir,basename(f.rfilename))
// setup.ts is bundled into index.mjs in the plugin root.
let migration
export async function missing(repair=false,signal){
 await (migration??=migrateModels(fileURLToPath(new URL('./',import.meta.url)))
  .catch(error=>{migration=undefined;throw error}))
 let bytes=0
 for(const f of manifest.files){
  if(repair?await valid(path(f),f,signal):await size(path(f))===f.size)continue
  const offset=await size(path(f)+'.part')
  bytes+=offset<f.size?f.size-offset:f.size
 }
 return bytes
}
export async function hasPartial(){
 for(const f of manifest.files){
  const offset=await size(path(f)+'.part')
  if(offset>0&&offset<f.size)return true
 }
 return false
}
export async function download(res,signal){
 const send=value=>res.write(JSON.stringify(value)+'\n')
 let total=await missing(true,signal)
 let left=total,last=0
 await mkdir(dir,{recursive:true})
 for(const f of manifest.files){
  const target=path(f),tmp=target+'.part'
  if(await valid(target,f,signal))continue
  let offset=await size(tmp)
  if(offset>=f.size)offset=0
  const url='https://huggingface.co/GilgameshWind/X-ASR-zh-en/resolve/'+manifest.revision+'/'+f.rfilename+'?download=true'
  const response=await fetch(url,{signal,headers:{Range:'bytes='+offset+'-'}})
  if(response.status===200){left+=offset;total+=offset;offset=0}
  else if(response.status!==206||!response.headers.get('content-range')?.startsWith('bytes '+offset+'-'))throw Error('download')
  const out=await open(tmp,offset?'a':'w')
  try{
   for await(const chunk of response.body){
    if(offset+chunk.length>f.size)throw Error('size')
    await out.writeFile(chunk)
    offset+=chunk.length;left-=chunk.length
    if(Date.now()-last>250){send({left,total});last=Date.now()}
   }
  }finally{await out.close()}
  if(!await valid(tmp,f,signal)){await unlink(tmp);throw Error('checksum')}
  await rename(tmp,target)
 }
 send({done:true})
}
