// Explicitly scoped to the read-only guide's temporary reviewer. Never store this
// token with merchant credentials or transmit normal sessions to a LAN endpoint.
const u = require('./util')
const lan = u.API_BASE === require('./lan')
const staging = lan && u.API_BASE.startsWith('https://')
const dimensions = ['商品新鲜度', '价格合理性', '服务态度', '卫生情况']
const reasons = ['广告引流', '辱骂攻击', '不实内容', '泄露隐私', '其他违规']
let grant = ''
function headers() {
  return lan ? (grant ? { 'X-Feedback-Preview': grant } : {}) : u.getAuthHeader()
}
async function request(path = '', data) {
  if (u.offline || staging) throw Error('此模式暂不提供在线评价')
  const result = await new Promise((resolve, reject) =>
    wx.request({
      url: u.API_BASE + '/api/market/comments' + path,
      method: data ? 'POST' : 'GET',
      data,
      header: { ...headers(), 'Content-Type': 'application/json' },
      timeout: 12000,
      success: resolve,
      fail: () => reject(Error('连接失败，请检查网络并重试')),
    }),
  )
  if (result.statusCode === 401) reset()
  if (result.statusCode < 200 || result.statusCode >= 300)
    throw Error(result.data?.error || '操作失败，请刷新后重试')
  return result.data
}
async function pair(code) {
  if (!lan || staging) throw Error('请在局域网开发版中扫码')
  const result = await request('/pair', { code })
  grant = result.token
}
function reset() {
  if (lan) grant = ''
  else u.clearAuth()
}
function upload() {
  return u.chooseAndUploadImage({ feedback: true, header: headers() })
}
module.exports = { lan, staging, dimensions, reasons, request, pair, reset, upload }
