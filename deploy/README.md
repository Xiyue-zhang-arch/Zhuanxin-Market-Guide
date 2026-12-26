# 篆新菜场游客试用包

仅用于模拟导览测试。只读查询复用小程序模拟数据与路线。无管理账号、私有上传、数据库或商家写入能力。不要用真实资料覆盖 sample.js 重新打包。需要实时商家功能时另行部署受控业务后端。

## 电脑验证
项目根目录运行 node test/stage.js，再用 PowerShell 运行 ./deploy/pack.ps1。只上传生成的 market-guest.tar.gz。解压后可直接用 node guest.js 验证，本机地址 http://127.0.0.1:38622/api/health 应返回 sample-read-only。

## Linux 测试机
准备支持的 Node.js LTS、systemd、Caddy 和已解析的测试域名。将压缩包解压到 /opt/market-guest，保证服务用户可读，确认 node 位于 /usr/bin/node。以管理员身份运行以下命令。

```sh
cd /opt/market-guest
install -m 644 market-guest.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now market-guest
curl -fsS http://127.0.0.1:38622/api/health
```

把 Caddyfile 中的 {$GUIDE_DOMAIN} 替换为真实测试域名，将站点块合并到现有 Caddy 配置。先执行 caddy validate --config /etc/caddy/Caddyfile，再执行 systemctl reload caddy。只对外提供站点 HTTP 和 HTTPS，保持 38622 仅本机监听。检查 HTTPS 下 /api/health、/api/market/catalog 可用，/api/admin 不可用。不要把 38620 或 38621 转发到公网。

## 微信测试
为开发预览设置 request、downloadFile 合法域名。将 miniprogram/utils/lan.js 临时设置为 module.exports = "https://实际测试域名"。使用开发版真机测试，原有局域网字样表示只读访客连接。电脑模拟器仍走本机。勿把试用地址用于正式版。测试结束恢复 lan.js 为空字符串并重新预览，移除 Caddy 对应站点并重载，执行 systemctl disable --now market-guest。正式服务、正式域名和真实数据须另行验收。
