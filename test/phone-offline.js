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
console.log('Offline OK',n)
}
run().catch(e=>{console.error(e);process.exitCode=1})
