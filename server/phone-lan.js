// Explicit opt-in for a trusted development LAN. Never proxy admin, credentials or writes.
const http = require('node:http')
const fs = require('node:fs')
const host = process.argv[2]
const config = __dirname + '/../miniprogram/utils/lan.js'
const save = url => fs.writeFileSync(config, 'module.exports = '+JSON.stringify(url)+'\n')
function createGuide(){return http.createServer(async (req,res)=>{
  const path=req.url.split('?')[0]
  if(req.method!=='GET'||!/^\/(api\/market\/(catalog|shop\/\d+|plan|qr)|sample\/\d+\.png|zx\/produce\/\d+\.png)$/.test(path))
    return res.writeHead(403).end()
  res.setHeader('Cache-Control','no-store')
  const source=req.socket.remoteAddress===req.socket.localAddress?'local':'lan'
  const client=req.headers['x-guide-client']==='wx-preview-v2'?'wx-preview-v2':/MicroMessenger|miniprogram/i.test(req.headers['user-agent']||'')?'wechat':'other'
  res.on('finish',()=>console.log(new Date().toISOString(),source,client,path,res.statusCode))
  try {
    const upstream=await fetch('http://127.0.0.1:38620'+req.url,{redirect:'error',signal:AbortSignal.timeout(6000)})
    res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')||'application/json'})
    res.end(Buffer.from(await upstream.arrayBuffer()))
  } catch { res.writeHead(502).end('{"error":"Start npm run market"}') }
})}
module.exports=createGuide
if(require.main===module){
if (host === 'off') { save(''); process.exit() }
if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    !Object.values(require('os').networkInterfaces()).flat().some(i=>i.address===host))
  throw Error('Choose the PC private IPv4 on a trusted hotspot')
createGuide().listen(38621,host,()=>{
  const base='http://'+host+':38621'
  save(base)
  console.log(base+'/api/market/catalog')
})
process.on('SIGINT',()=>{save('');process.exit()})
}
