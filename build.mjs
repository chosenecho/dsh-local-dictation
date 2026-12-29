import {build} from 'esbuild'
import {writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const nodePaths=process.env.DSH_MODULES?[resolve(process.env.DSH_MODULES)]:[]
// Build both halves of the protocol before replacing either entry point.
const output=process.env.DICTATION_BUILD_DIR||'.'
const host=await build({entryPoints:['host/session.ts'],bundle:true,platform:'node',format:'esm',target:'es2022',nodePaths,external:['@deepseek-ai/dsh-typert-protocol','@deepseek-ai/dsh-llm','@deepseek-ai/dsh-auxiliary-model'],outfile:resolve(output,'index.mjs'),write:false})
const client=await build({entryPoints:['client/dictation.ts'],bundle:true,format:'cjs',target:'chrome125',nodePaths,external:['react','react-dom'],minify:true,write:false,
  banner:{js:"window.__ModuleLoader__.load({id:'dsh-voice-input-together',factory(require){const module={exports:{}},exports=module.exports;"},
  footer:{js:'return module.exports}})'},outfile:resolve(output,'client.js')})
for(const file of [...host.outputFiles,...client.outputFiles])await writeFile(file.path,file.contents)
