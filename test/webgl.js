const fs=require('fs')
const {data}=require('../miniprogram/utils/sample')
const {chromium}=require('playwright-core')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 try{
 const p=await browser.newPage({viewport:{width:354,height:300},deviceScaleFactor:2})
 await p.setContent('<style>body{background:#081b42}canvas{position:absolute;inset:0;width:354px;height:300px}</style><canvas width=708 height=600></canvas><canvas width=708 height=600></canvas>')
 for(const name of ['scene','sandbox'])await p.addScriptTag({content:'window.'+name+'=(()=>{const module={};'+fs.readFileSync('miniprogram/utils/'+name+'.js','utf8')+';return module.exports})()'})
 await p.evaluate(({shops,facilities})=>{
 const [c,a]=document.querySelectorAll('canvas'), renderer=scene(c),ctx=a.getContext('2d')
 ctx.scale(2,2)
 for(const angle of [0,1,.41]){
 renderer.draw(354,300,shops,1000,angle,1)
 const gl=c.getContext('webgl')
 if(gl.getError())throw Error('WebGL error')
 const px=new Uint8Array(4)
 gl.readPixels(354,300,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
 if(px[2]<60)throw Error('empty floor')
 sandbox(ctx,354,300,shops,[{x:24,z:2},{x:24,z:21},{x:5,z:21},{x:5,z:17}],1000,angle,1,facilities,true)
 }
 },data)
 await p.screenshot({path:'test/scene-preview.png'})
 console.log('WebGL OK')
 } finally{await browser.close()}
})()