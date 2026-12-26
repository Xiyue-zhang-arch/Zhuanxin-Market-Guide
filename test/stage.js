const assert=require('node:assert/strict')
const app=require(process.argv[2]||'../deploy/guest')()
app.listen(0,'127.0.0.1',async()=>{
 try{
  const get=(p,method='GET')=>fetch('http://127.0.0.1:'+app.address().port+p,{method})
  assert.equal((await (await get('/api/market/catalog')).json()).shops.length,20)
  assert.equal((await (await get('/api/market/plan?from=entrance_1_7000&to=shop_1000')).json()).distance,42)
  assert.equal((await get('/api/market/shop/1000')).status,200)
  assert.equal((await get('/api/market/qr?code=ZX:entrance_1_7000')).status,200)
  assert.equal((await get('/zx/produce/13.png')).status,200)
  for(const path of ['/api/admin','/api/auth/login','/utils/sample.js','/api/market/me'])assert.equal((await get(path)).status,404)
  assert.equal((await get('/api/market/catalog','POST')).status,405)
  console.log('Guest staging OK')
 }finally{app.close()}
})
