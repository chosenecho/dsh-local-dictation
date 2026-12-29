import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {DictationError,handleFailure} from '../client/errors.mjs'

const languages=['zh','en','ja','es','fr','de','ru','pt']
const json=path=>JSON.parse(readFileSync(path,'utf8'))
const dictionary=lang=>json('client/locales/'+lang+'.json')
const en=dictionary('en')
const params=text=>[...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort()

test('every DSH locale has the same messages and placeholders',()=>{
 assert.deepEqual(params(en['setup.privacy']),['model'])
 for(const lang of languages){
  const dict=dictionary(lang)
  assert.deepEqual(Object.keys(dict).sort(),Object.keys(en).sort(),lang)
  for(const [key,value] of Object.entries(dict)){
   assert.ok(value.trim(),lang+' '+key)
   assert.deepEqual(params(value),params(en[key]),lang+' '+key)
   assert.doesNotMatch(value.replace(/\{\w+\}/g,''),/[{}]/)
  }
 }
})

test('runtime message keys match the client dictionaries',()=>{
 const used=new Set()
 for(const file of readdirSync('client').filter(f=>/\.(ts|mjs)$/.test(f)).concat('locales/index.ts')){
  const src=readFileSync('client/'+file,'utf8')
  for(const [,key] of src.matchAll(/['"]((?:shortcut|action|setup|download|mode|status|hint|a11y|notice|error)\.\w+)['"]/g))used.add(key)
 }
 assert.deepEqual([...used].sort(),Object.keys(en).sort())
})

test('market, shortcut and standalone index agree in all eight languages',()=>{
 const index=json('index.json')
 assert.equal(json('package.json').name,'dsh-voice-input-together')
 const [current,legacy]=index.plugins
 assert.equal(index.plugins.length,2)
 assert.equal(current.name,json('package.json').name)
 assert.equal(current.title.zh,'一起听写')
 assert.equal(current.title.en,'Dictate Together')
 assert.equal(legacy.name,'dsh-local-dictation')
 assert.equal(legacy.versions[0].version,'0.2.3')
 assert.ok(current.versions.every(v=>!legacy.versions.some(old=>old.source.commit===v.source.commit)))
 for(const lang of languages){
  const {meta}=json('locale/'+lang+'.json')
  assert.equal(meta.title,dictionary(lang)['shortcut.toggle'])
  assert.equal(meta.detail,lang==='zh'?'README.md':'README.en.md')
  assert.ok(index.title[lang].includes(meta.title))
  assert.equal(index.plugins[0].description[lang],meta.description)
  assert.equal(current.title[lang],meta.title)
 }
})

test('only known errors select a specific message, independent of error text',()=>{
 const calls=[]
 const session={finish:(undo,key)=>calls.push(key),interrupt:()=>calls.push('interrupt')}
 for(const msg of ['内部错误','Unknown error','error.write'])handleFailure(session,Error(msg),'error.start')
 handleFailure(session,new DOMException('denied','NotAllowedError'),'error.start')
 handleFailure(session,Object.assign(new Error('x'),{name:'NotReadableError'}),'error.start')
 handleFailure(session,{name:'NotFoundError'},'error.start')
 session.stop=()=>{}
 handleFailure(session,new DictationError('error.draftChanged'),'error.start')
 handleFailure(session,new DictationError('error.interrupted'),'error.start')
 handleFailure(session,Error('内部错误'),'error.start')
 assert.deepEqual(calls,['error.start','error.start','error.start','error.micDenied','error.micUnavailable','error.micMissing','error.draftChanged','interrupt','interrupt'])
})
