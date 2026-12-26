const fs=require('fs'),{data}=require('../miniprogram/utils/sample')
const {chromium}=require('playwright-core')
;(async()=>{
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2})
const read=x=>fs.readFileSync('miniprogram/'+x,'utf8')
let body=read('pages/map.wxml').split('<view class="steps"')[0].replace(/<view wx:if="{{error\|\|mapError}}"[^\n]*/,'').replace(/<button class="lit grow" wx:elif[^\n]*/,'').replace(/<(\/?)(view|text)\b/g,(_,slash,t)=>'<'+slash+(t==='view'?'div':'span')).replace(/{{(.*?)}}/g,(_,exp)=>{const motion=false,selected=data.shops.find(m=>m.id===1000),name=selected.name,flat=false,offline=false,start='南入口',distance=42,seconds=35,steps=[1];return eval(exp)})
const css=(read('app.wxss')+read('pages/map.wxss')).replace(/\bpage\s*\{/g,'body{').replace(/([\d.]+)rpx/g,(_,n)=>n*.52+'px')
await p.setContent('<style>body{margin:0}button{font-family:inherit}'+css+'</style>'+body)
for(const name of ['scene','sandbox'])await p.addScriptTag({content:'window.'+name+'=(()=>{const module={};'+read('utils/'+name+'.js')+';return module.exports})()'})
await p.evaluate(({shops,facilities})=>{
const [c,a]=document.querySelectorAll('canvas'),w=a.clientWidth,h=a.clientHeight
for(const canvas of [c,a]){canvas.width=w*2;canvas.height=h*2}
const ctx=a.getContext('2d');ctx.scale(2,2)
scene(c).draw(w,h,shops,1000,.41,1)
sandbox(ctx,w,h,shops,[{x:24,z:2},{x:24,z:21},{x:5,z:21},{x:5,z:17}],1000,.41,1,facilities,true)
},data)
console.log(await p.evaluate(()=>[document.body.scrollWidth,document.querySelector('.console').getBoundingClientRect().bottom]))
await p.screenshot({path:'test/native-night.png',scale:'css',fullPage:true})
}finally{await b.close()}
})()