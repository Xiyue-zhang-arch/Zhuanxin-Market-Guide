const {data, paths, points} = require('./sample')
function read(path) {
  const [name, query = ''] = path.split('?')
  const params = {}
  query.split('&').forEach(pair => {
    const [k,v] = pair.split('=')
    params[k] = decodeURIComponent(v || '')
  })
  const from = data.nodes.some(n=>n.code===params.from) ? params.from : data.from
  const row = paths[from]
  if (name === 'plan') {
    const [distance, codes] = row[params.to]
    return { distance, segments: [{ points: codes.map(code=>points[code]) }] }
  }
  if (name.startsWith('shop/')) {
    const shop = data.shops.find(m=>m.id===Number(name.slice(5)))
    if (shop) return shop
    throw Error('未找到模拟摊位')
  }
  if (name !== 'catalog') throw Error('此功能需要联网服务')
  const q = params.q || '', cat = params.category
  const near = (a,b)=>a.distance-b.distance
  const shops = data.shops.map(m=>({
    ...m, distance:row[m.node][0],
    products:m.products.filter(p=>(!cat || p.category===cat) &&
      [m.name,m.category,p.productName,p.category].some(v=>v && v.includes(q)))
  })).filter(m=>m.products.length || (!cat && [m.name,m.category].some(v=>v.includes(q)))).sort(near)
  const facilities = require('./facilities')(data.facilities,params.facilityType,code=>row[code]?.[0] ?? null)
  return {...data, from, shops, facilities}
}
module.exports = {read}
