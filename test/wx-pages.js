const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const config=require('../project.config.json')
const root=path.resolve(__dirname,'..',config.miniprogramRoot)
const pages=require(path.join(root,'app.json')).pages
const graph=new Set(),files=new Set()
function visit(f){
  if(graph.has(f))return
  graph.add(f)
  for(const ext of ['js','wxml','json','wxss'])assert(fs.existsSync(path.join(root,f+'.'+ext)),f+'.'+ext)
  const cfg=require(path.join(root,f+'.json'))
  if(!pages.includes(f))assert.equal(cfg.component,true,f)
  for(const ref of Object.values(cfg.usingComponents||{})){
    visit(ref.startsWith('.')?path.posix.join(path.posix.dirname(f),ref):'miniprogram_npm/'+ref)
  }
  add(f+'.wxml')
}
function add(file){
  if(files.has(file))return
  files.add(file)
  for(const m of fs.readFileSync(path.join(root,file),'utf8').matchAll(/(?:src=|require\()\s*["']([^"']+\.(?:wxs|wxml))["']/g))
    add(path.posix.join(path.posix.dirname(file),m[1]))
}
pages.forEach(visit)
for(const f of pages){
 const registered=[]
 const cache=new Map()
 function load(file){
  if(cache.has(file))return cache.get(file).exports
  const module={exports:{}}
  cache.set(file,module)
  const js=fs.readFileSync(path.join(root,file+'.js'),'utf8')
  const resolve=ref=>load(path.posix.join(path.posix.dirname(file),ref))
  new Function('Page','require','exports','module','wx',js)(p=>registered.push(p),resolve,module.exports,module,{getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),getDeviceInfo:()=>({platform:'ios'})})
  return module.exports
 }
 load(f)
 assert.equal(registered.length,1,f)
 for(const m of fs.readFileSync(path.join(root,f+'.wxml'),'utf8').matchAll(/(?:bind|catch):?\w+="(\w+)"/g))
   assert.equal(typeof registered[0][m[1]],'function',f+' '+m[1])
 console.log('isolated Page registration',f)
}
const exe=process.argv[2]
if(exe)for(const mode of ['-lla','-llw']){
 const paths=[...graph].map(f=>'./'+f).join(',')
 const result=require('node:child_process').execFileSync(exe,[mode,paths,...[...files].map(f=>'./'+f)],{cwd:root,encoding:'utf8',maxBuffer:10*1024*1024})
 const keys=Object.keys(JSON.parse(result).generateFunctionContent)
 console.log(mode,keys)
 for(const f of graph)assert(keys.some(k=>k.endsWith(f)),f)
}
