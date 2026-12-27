const assert=require('node:assert/strict')
const server=require('../server/phone-lan')()
server.listen(0,'127.0.0.1',async()=>{
  try {
    const base='http://127.0.0.1:'+server.address().port
    require('../miniprogram/utils/lan')
    require.cache[require.resolve('../miniprogram/utils/lan')].exports=base
    const ctx=new Proxy({},{get:()=>()=>{}})
    let map
    global.Page=p=>{map=p;p.setData=d=>Object.assign(p.data,d)}
    global.wx={
      getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
      getDeviceInfo:()=>({platform:'ios'}),getWindowInfo:()=>({pixelRatio:2}),
      createSelectorQuery:()=>({in(){return this},select(){return this},fields(){return this},
        exec(cb){cb([{node:{getContext:()=>ctx},width:354,height:300}])}}),
      getStorageSync:()=>'',showToast:console.log,
      request:async o=>{
        if(o.url.includes('/api/market/comments')){
          assert(!o.header.authorization)
          assert.equal(o.method,'GET')
        }else assert.equal(o.header['X-Guide-Client'],'wx-preview-v2')
        assert(o.url.startsWith(base+'/'))
        const res=await fetch(o.url)
        o.success({statusCode:res.status,data:await res.json()})
      }
    }
    const u=require('../miniprogram/utils/util')
    assert.equal(u.offline,false)
    assert.equal(u.toImageUrl('http://localhost:38620/sample/1000.png'),base+'/sample/1000.png')
    assert.equal(u.art,'/art/')
    assert(require('fs').existsSync(__dirname+'/../miniprogram/art/13.png'))
    for(const url of [base+'/zx/produce/13.png',base+'/sample/1000.png',base+'/api/market/shop/1000'])
      assert.equal((await fetch(url)).status,200,url)
    assert.equal((await fetch(base+'/')).status,403)
    assert.equal((await fetch(base+'/api/market/catalog',{method:'POST'})).status,403)
    require('../miniprogram/pages/home')
    const home=map, request=wx.request
    wx.getNetworkType=o=>o.success({networkType:'5g'})
    wx.request=o=>o.fail({errMsg:'request:fail timeout'})
    await home.refresh()
    assert.equal(home.data.requestError,'request:fail timeout')
    assert.match(home.data.advice,/移动网络/)
    await home.switchMode()
    assert(home.data.offline && home.data.shops.length===20)
    wx.request=request
    await home.switchMode()
    assert(!home.data.offline)
    const template=require('fs').readFileSync(__dirname+'/../miniprogram/pages/home.wxml','utf8')
    for(const [,handler] of template.matchAll(/(?:bind:?(?:tap|change|submit|clear)|catchtap)="(\w+)"/g))
      assert.equal(typeof home[handler],'function',handler)
    assert.match(template,/row goods" bindtap="detail"/)
    assert.match(template,/bindtap="detail">查看详情/)
    const event=dataset=>({currentTarget:{dataset}})
    let url,preview,reason
    wx.navigateTo=o=>{url=o.url;assert(require('../miniprogram/app.json').pages.includes(url.slice(1).split('?')[0]))}
    wx.previewImage=o=>{preview=o.current}
    wx.setStorageSync=()=>{}
    wx.scanCode=o=>o.success({result:'ZX:entrance_1_7000'})
    await home.retry()
    await home.choose({detail:{value:0}})
    await home.scan()
    await home.filter({detail:{value:0}})
    for(const mode of home.data.modes)await home.tab(event({mode}))
    await home.tab(event({mode:'公共设施'}))
    await home.facilityFilter(event({type:'wc'}))
    assert(home.data.facilities.length && home.data.facilities.every(f=>f.type==='wc'))
    home.map(event({id:home.data.facilities[0].id,kind:'facility',plan:'1'}))
    assert(url.includes('kind=facility'))
    await home.tab(event({mode:'逛摊位'}))
    home.merchant();assert.equal(url,'/pages/merchant')
    home.map(event({}));assert(url.startsWith('/pages/map?'))
    await home.search({type:'submit',detail:{value:'鲜花饼'}})
    assert.equal(home.data.shops.length,4)
    assert.equal(home.data.connection,'已连接')
    assert.equal(home.data.requestError,'')
    const item=home.data.shops[0]
    home.preview(event({urls:item.showcase[0].photos}))
    assert(preview)
    home.detail(event({id:item.id}))
    assert.equal(url,'/pages/shop?id='+item.id)
    require('../miniprogram/pages/shop')
    const shop=map
    shop.onLoad({id:new URL(url,base).searchParams.get('id')})
    await shop.onShow()
    assert.equal(shop.data.m.id,item.id)
    shop.comments()
    require('../miniprogram/pages/comments')
    await map.onLoad(Object.fromEntries(new URL(url,base).searchParams))
    assert.equal(map.data.lan,true)
    assert.equal(map.data.readOnly,false)
    assert.equal(map.data.viewer,'anonymous')
    assert.equal(map.data.failed,'')
    assert.equal(map.data.shop,shop.data.m.name)
    await home.onShow()
    assert.equal(home.data.shops.length,4)
    const go=wx.navigateTo
    wx.navigateTo=o=>o.fail({errMsg:'navigation rejected'})
    wx.showModal=o=>{reason=o.content}
    home.detail(event({id:item.id}))
    assert.equal(reason,'navigation rejected')
    wx.navigateTo=go
    home.map(event({id:1000,kind:'merchant',plan:'1'}))
    require('../miniprogram/pages/map')
    map.onReady()
    await map.onLoad(Object.fromEntries(new URL(url,base).searchParams))
    assert.equal(map.data.distance,42)
    const m=map.shops.find(s=>s.id!==1000)
    const c=Math.cos(map.angle),s=Math.sin(map.angle)
    const a={x:177+3*((m.x-48)*c-(m.z-32)*s),y:150+3*(3-.68*((m.x-48)*s+(m.z-32)*c)-.733*4)}
    map.begin({touches:[a]})
    map.end({changedTouches:[a]})
    assert.equal(map.data.selected.id,m.id)
    for(let i=0;i<50&&!map.routePoints.length;i++)await new Promise(r=>setTimeout(r,30))
    assert.equal(map.data.distance,m.distance)
    map.begin({touches:[a]});map.move({touches:[{x:a.x+20,y:a.y}]})
    assert(map.angle>.41)
    map.mode(event({mode:"2d"}));assert.equal(map.angle,0)
    map.mode(event({mode:"3d"}));assert.equal(map.angle,.41)
    map.begin({touches:[a,{x:a.x+10,y:a.y}]})
    map.move({touches:[a,{x:a.x+20,y:a.y}]})
    assert.equal(map.zoom,2)
    console.log('Loopback guide, images, route, pick, rotate, pinch OK')
  }finally{server.close()}
})
