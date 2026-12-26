function hint(error, network) {
  if (/HTTP 502/.test(error)) return '已到达电脑，市场后台未响应。请检查 38620 服务。'
  if (/^HTTP|目录响应/.test(error)) return '已收到服务响应，请核对接口返回内容。'
  if (/domain|合法域名/i.test(error)) return '微信限制了此地址。仅开发版可在右上角菜单打开调试后重试。'
  if (/permission|denied|not allowed|权限/i.test(error)) return '请检查系统设置中微信的本地网络权限。'
  if (network==='none') return '手机没有可用网络，请先连接 Wi-Fi。'
  if (/^(2g|3g|4g|5g)$/i.test(network)) return '微信当前使用移动网络。如本机正在开热点，请改用另一台设备提供热点，让电脑和手机同时接入。'
  return '在手机浏览器测试下方地址。若能看到 shops，请检查微信本地网络权限及开发版调试设置。'
}
module.exports=hint
