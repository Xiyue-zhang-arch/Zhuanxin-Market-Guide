const assert=require('assert')
require('../miniprogram/utils/lan')
require.cache[require.resolve('../miniprogram/utils/lan')].exports=''
global.wx={getDeviceInfo:()=>({platform:'ios'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),getStorageSync:()=>'',request:()=>{throw Error('network')}}
let page
global.Page=o=>{page=o;o.setData=d=>Object.assign(o.data,d)}
async function run(){
require('../miniprogram/pages/home')
await page.refresh()
assert.equal(page.data.shops.length,20)
assert(page.data.offline)
page.data.q='鲜花饼'
await page.refresh()
assert(page.data.shops.length)
require('../miniprogram/pages/shop')
page.onLoad({id:'1000'})
await page.onShow()
assert.equal(page.data.m.id,1000)
assert.equal(page.data.distance,42)
require('../miniprogram/pages/map')
await page.onLoad({from:'entrance_1_7000'})
assert.equal(page.data.stalls.length,20)
page.select({currentTarget:{dataset:{id:1000}}})
assert.equal(page.data.selected.id,1000)
await page.onLoad({from:'entrance_1_7000',id:'1000',kind:'merchant',plan:'1'})
assert.equal(page.data.distance,42)
assert(page.data.steps.length)
const {read}=require('../miniprogram/utils/demo')
let n=0
for(const {code} of read('catalog').nodes){
const {shops,facilities}=read('catalog?from='+code)
for(const m of [...shops,...facilities]){
const r=read('plan?from='+code+'&to='+(m.node||m.nodeCode))
assert.equal(r.distance,m.distance)
assert(r.segments[0].points.every(Boolean))
n++
}}
const storage = new Map()
wx.getStorageSync = key => storage.get(key)
wx.setStorageSync = (key,value) => storage.set(key,value)
wx.removeStorageSync = key => storage.delete(key)
wx.showToast = () => {}
require('../miniprogram/pages/comments')
await page.onLoad({id:'1000'})
assert(page.data.readOnly)
page.write()
page.rate({currentTarget:{dataset:{row:0,value:4}}})
page.setData({body:'测试草稿'})
page.draft()
assert(page.data.draft)
assert.deepStrictEqual(storage.get('feedbackDraft:1000'),{ratings:[4,0,0,0],body:'测试草稿'})
page.clearDraft()
assert(!storage.size)
console.log('Offline OK',n,'routes and local feedback draft')
}
run().catch(e=>{console.error(e);process.exitCode=1})
