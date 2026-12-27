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

## 摊位评价

以下接口前缀为 `/api/market/comments`。电脑端沿用 Bearer 登录态，手机临时身份仅使用请求头 `X-Feedback-Preview`。URL 不接受令牌。

| 方法和路径 | 权限 | 参数及用途 |
|---|---|---|
| GET / | 公开 | shop 为摊位 ID，before 可选。返回 summary、items、more、viewer 和本人的 mine，每页最多 10 条 |
| POST / | 独立顾客或临时身份 | shop、body（1 至 300 字）、scores（按新鲜度、价格、服务、卫生排列的四个 1 至 5 整数）、images（最多 3 个本人上传的图片标识）。返回 201 待审核 |
| POST /photo、/discard | 同上 | multipart 字段 image，最多 5 MB。上传返回 data.url 作为提交标识，移除时传 key。未提交的图片 24 小时后失效，定期清理 |
| GET /media/:key | 公开图或管理员 | 返回压缩 JPEG，未公开的图片对普通用户返回 404 |
| POST /:id/like | 顾客 | 布尔值 liked，不允许给自己或自己的摊位点赞 |
| POST /:id/report | 参与者 | reason 为预设原因，评价和回复均可举报 |
| POST /:id/reply | 当前摊主 | body 为 1 至 200 字，回复进入待审 |
| POST /:id/withdraw | 本人 | 删除自己的评价或回复。删除主评价会连同回复、图片和互动一起删除 |
| GET /queue | 管理员 | mode 选 pending、reports、published，可传 before |
| POST /:id/moderate | 管理员 | action 选 approve、reject、hide、keep。驳回或下架须填 reason |
| POST /invite | 管理员 | 生成一次性试评码，或传 revoke 为 true 撤销所有临时授权 |
| POST /pair、/leave | 手机试评 | 用扫码结果中去掉 ZX-COMMENT: 前缀的 code 换取 30 分钟授权，退出时带临时请求头 |

热点代理不转发后台、普通登录或商家回复请求。具体步骤见[手机试评](手机沙盘验收.md#手机试评)。
