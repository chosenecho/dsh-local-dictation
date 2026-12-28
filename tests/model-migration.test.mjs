import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {buildSync} from 'esbuild'

// Exercise setup at its packaged location with small, checksummed stand-ins.
function fixture(t){
 const home=mkdtempSync(join(tmpdir(),'dictation-model-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 const pkg=join(home,'profiles/desktop/node_modules/dsh-voice-input-together')
 const rel='models/X-ASR-zh-en/160ms'
 const old=join(pkg,rel),dir=join(home,'voice-input-together',rel)
 mkdirSync(old,{recursive:true})
 cpSync('host',join(home,'host'),{recursive:true})
 const files=['decoder','encoder','joiner','tokens'].map(name=>{
  writeFileSync(join(old,name),name)
  return {rfilename:'model/'+name,size:name.length,lfs:{sha256:createHash('sha256').update(name).digest('hex')}}
 })
 writeFileSync(join(home,'host/model.json'),JSON.stringify({files}))
 const outfile=join(pkg,'index.mjs')
 const bundle=buildSync({entryPoints:[join(home,'host/setup.ts')],bundle:true,platform:'node',format:'esm',write:false})
 writeFileSync(outfile,bundle.outputFiles[0].contents)
 const env={...process.env,DSH_HOME:home,DSH_DICTATION_MODELS:''}
 const run=(...args)=>execFileSync(process.execPath,args,{env,encoding:'utf8',stdio:'pipe'})
 const check=()=>Number(run('--input-type=module','-e',
  `import {missing} from '${pathToFileURL(outfile)}';console.log(await missing(true))`))
 return {old,dir,env,check}
}

test('启动时迁移并校验旧模型，旧目录移除后仍可离线复用',t=>{
 const {old,dir,check}=fixture(t)
 assert.equal(check(),0)
 for(const name of ['decoder','encoder','joiner','tokens']){
  assert.equal(readFileSync(join(dir,name),'utf8'),name)
  assert.equal(readFileSync(join(old,name),'utf8'),name)
 }
 renameSync(old,old+'-removed')
 assert.equal(check(),0)
})

test('启动迁移跳过有效文件，校验失败保留原件，重试仅补缺失文件',t=>{
 const {old,dir,check}=fixture(t)
 writeFileSync(join(old,'encoder'),'damaged')
 assert.equal(check(),'encoder'.length)
 assert.equal(readFileSync(join(old,'encoder'),'utf8'),'damaged')
 assert.ok(!existsSync(join(dir,'encoder')))
 writeFileSync(join(old,'encoder'),'encoder')
 assert.equal(check(),0)
 const target=join(dir,'encoder')
 const before=statSync(target,{bigint:true})
 assert.equal(check(),0)
 assert.equal(statSync(target,{bigint:true}).ino,before.ino)
 assert.equal(statSync(target,{bigint:true}).mtimeNs,before.mtimeNs)
})

test('显式指定模型目录时跳过迁移',t=>{
 const {old,dir,env,check}=fixture(t)
 env.DSH_DICTATION_MODELS=old
 assert.equal(check(),0)
 assert.ok(!existsSync(dir))
})
