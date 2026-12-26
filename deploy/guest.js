// Staging only. Local copy of the sanitized visitor snapshot, no admin routes.
const http=require('node:http')
const fs=require('node:fs')
const pack=fs.existsSync(__dirname+'/utils/sample.js')?__dirname:__dirname+'/../miniprogram'
const {read}=require(pack+'/utils/demo')
const {data}=require(pack+'/utils/sample')
const nodes=new Set(data.nodes.map(n=>n.code))
function create(){
 return http.createServer({maxHeaderSize:8192,requestTimeout:10000},(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  const send=(code,obj)=>{
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(obj))
  }
  if(req.method!=='GET')return send(405,{error:'只读演示'})
  if(req.url.length>2048)return send(414,{error:'请求过长'})
  try{
   const {pathname,searchParams:q}=new URL(req.url,'http://localhost')
   if(pathname==='/api/health')return send(200,{ok:true,mode:'sample-read-only'})
   const picture=pathname.match(/^\/zx\/produce\/(01|06|07|08|13|14|16)\.png$/)
   if(picture){
     res.writeHead(200,{'Content-Type':'image/png'})
     return fs.createReadStream(pack+'/art/'+picture[1]+'.png').on('error',()=>res.destroy()).pipe(res)
   }
   const match=pathname.match(/^\/api\/market\/(catalog|plan|qr|shop\/\d+)$/)
   if(!match)return send(404,{error:'未开放'})
   if(match[1]==='qr'){
     const node=data.nodes.find(n=>'ZX:'+n.code===q.get('code'))
     return node?send(200,node):send(404,{error:'未知演示码'})
   }
   if(q.get('from')&&!nodes.has(q.get('from')))return send(400,{error:'未知起点'})
   if(match[1]==='plan'&&(!nodes.has(q.get('from'))||!nodes.has(q.get('to'))))return send(400,{error:'无效节点'})
   const query=['q','category','from','to','facilityType'].map(k=>k+'='+encodeURIComponent(q.get(k)||'')).join('&')
   send(200,read(match[1]+'?'+query))
  }catch{send(400,{error:'无效的模拟数据请求'})}
 })
}
module.exports=create
if(require.main===module)create().listen(38622,'127.0.0.1')
