# 本地接口
根地址 http://127.0.0.1:38620 。下表以 /api/market 为前缀。请求体使用 JSON，登录后带 Authorization 头，值为 Bearer 加空格及 token。错误以 HTTP 状态和 error 字段返回。

|方法及路径|访问者|输入和返回|
|---|---|---|
|GET /catalog|公开|from 节点码、q 关键词、category 分类。返回摊位、商品、设施、节点和路网距离。submit=1 记录搜索，facility=1 标记设施查询|
|GET /shop/:id|公开|店铺及可见商品，记录一次浏览请求|
|GET /plan|公开|from 和 to 指定节点，返回 path、segments 和 distance。同点由原生页直接提示|
|GET /code.png|公开|node 节点码，返回演示二维码|
|GET /qr|公开|code 如 ZX:entrance_1_7000，未绑定返回 400|
|POST /register|公开|username、password。注册后调用 POST /api/auth/login，退出用 POST /api/auth/logout|
|POST /apply|独立注册账号|shop 数字摊位 ID、contact 联系人|
|GET /me|登录账号|claim 和审核通过的 shop，含 views、全部商品|
|POST /profile|已审核|name、desc、cover、inside、open、openTime、closeTime，按需提交|
|POST /product|已审核|productName、price、unit、category、imageUrl、images。带 id 时部分更新，hidden 控制下架，soldOut 标记今日售罄|
|GET /review|管理员|申请、设施、节点、分类和按事件对象汇总的请求次数|
|POST /review|管理员|user_id、shop、contact、status。approved 批准，rejected 驳回或撤销|
|POST /facility|管理员|name、type、nodeCode，附 id 时修改|
|POST /category|管理员|name 新增分类|

图片单独 POST /api/uploads/image，multipart 字段 image，5 MB 以内，接受 JPG、PNG、WebP。返回 data.url 相对路径。商家只对获批店铺有写权限。无令牌返回 401，跨店返回 403，重复绑定返回 409。
