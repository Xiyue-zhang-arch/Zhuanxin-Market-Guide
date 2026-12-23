# 篆新农贸市场 · 微信导览本地演示版

本项目从 gt 广场主仓分支改造。模拟区包含 20 家商户、100 件商品、2 个入口和 52 个节点。所有位置、名称、示意图片及价格均为开发样例。

- 启动篆新服务用 `npm.cmd run market`。打开 [三维导航示例](http://127.0.0.1:38620/guide?from=entrance_1_7000&id=1000&plan=1) 或 [管理后台](http://127.0.0.1:38620/)。本地管理员为 `admin`，口令 `Admin@2026`。禁止向公网开放。
- 在微信开发者工具导入当前 market 目录。首页搜鲜花饼，打开任意摊位，选择起点，查看文字路线并打开三维地图。[南入口模拟二维码](http://127.0.0.1:38620/api/market/code.png?node=entrance_1_7000) 仅供测试。
- 商家入口注册独立测试账号，选择摊位提交认领。管理员登录后点击右下角「摊位审核与设施」批准。商家重新进入页面，上传图片并发布，返回首页搜索验证。
- `npm.cmd run test:upstream` 运行原版回归，`npm.cmd run test:market` 运行隔离测试并调用本机 Chrome，`npm.cmd run build:wx` 构建微信依赖并检查 WXML。
- 详见 [开发进度](docs/开发进度.md)、[部署指南](docs/部署指南.md)、[测试报告](docs/测试报告.md)、[复用分析](docs/开源项目复用分析.md)、[系统架构](docs/系统架构.md)、[数据库设计](docs/数据库设计.md)、[接口文档](docs/API接口文档.md) 与 [数据采集规范](docs/市场数据采集规范.md)。

以下为上游原始项目说明，端口、命令和演示场景以各自模式为准。

---
# gt广场 · 商场实时监测与室内导航系统

把**三维室内导航**、**实时客流监测**和**商户信息管理**做进一个网页里：顾客打开链接就能看楼层结构、找店、看排队、跟着路径动画走；运营看实时看板；管理员改基础数据当场生效。

一个商场（B1 / 1F / 2F / 3F，72 家店、242 个商品、201 个拓扑节点）的完整可运行实例，不依赖任何专用硬件。

![Node](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3%20WAL-003B57?logo=sqlite&logoColor=white)
![Vue](https://img.shields.io/badge/Vue-3.4-4FC08D?logo=vue.js&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?logo=three.js&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue)

## 预置演示账号

首次启动导入种子数据时会创建以下三个账号，口令仅用于本地体验：

| 账号 | 口令 | 进入页面 |
|---|---|---|
| `guest` | `Guest@2026` | 顾客导览：搜索、二维/三维视图、路径导航、智能导览助手 |
| `ops` | `Ops@2026` | 运营看板：KPI、客流趋势、楼层业态筛选、报表导出 |
| `admin` | `Admin@2026` | 管理后台：商户产品维护、批量导入导出、拓扑与平面图、仿真参数、账号与审计 |

> 口令在数据库中只保存 scrypt 派生值与盐，不含明文；公开部署前请务必在管理后台重置。

## 界面

<table>
<tr>
<td width="50%"><img src="docs/screenshot-2d.png" alt="二维平面图与路径导航"><br><sub>二维平面图：七图层独立显隐、路径高亮、点击联动三维</sub></td>
<td width="50%"><img src="docs/screenshot-3d.png" alt="立体框架与商户详情"><br><sub>立体框架视图：楼层堆叠、营业状态着色、右侧列表与左侧详情</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshot-status.png" alt="系统状态与自检"><br><sub>状态页：14 张表行数、13 个索引、五项自检（健康检查 / 首屏 / 鉴权 / 拓扑 / 实时状态）</sub></td>
</tr>
</table>

## 能做什么

**顾客端**
- 商户列表与详情：营业状态（营业中 / 即将打烊 / 已打烊 / 休息 / 状态未知）、人均消费分档、招牌产品、实时人数与预计等位
- 三维立体框架（WebGL）与二维平面图双视图，点击任一视图另一侧同步高亮
- A\* 跨楼层路径规划 + 路径动画：CatmullRom 曲线匀速推进、0.5x / 1x / 2x 倍速、视角跟随
- 定位：手动选点或扫码回调，顶部显示楼层、底部显示坐标与精度范围
- 就近设施一键导航（卫生间 / 母婴室 / 无障碍 / 客梯 / 扶梯 / 服务台 / 出入口）
- 智能导览助手：自然语言找店、查排队、找设施并直接发起导航，支持“第一家”“它家”等指代与复合问句

**运营端**
- 在场总人数 / 排队总人数 / 满员店铺数、分时客流趋势、店铺排名（可按楼层业态筛选、按人数排队排序）
- 客流报表导出

**管理端**
- 商户与产品增删改查、CSV 批量导入导出、楼层拓扑节点与邻接编辑、平面图上传与店铺区域绘制
- 数据源切换（仿真 / 设备采集 / 人工录入）、仿真参数与演示时钟、配置发布前校验
- 账号管理（新建 / 重置口令 / 启停用）与操作审计
- 系统状态页 `/status.html`：库自检与接口五项检查

## 技术栈

| 层 | 选型 |
|---|---|
| 运行时 | Node.js 20+（推荐 22 LTS） |
| 后端框架 | Express 4.21 |
| 数据库 | SQLite 3（WAL），better-sqlite3 11 同步驱动 + 预编译语句 |
| 实时通信 | ws 8.18，单端口复用 `/ws` |
| 前端 | Vue 3.4 运行时构建（无打包、单文件分发） |
| 三维 | Three.js（WebGL），无 WebGL 时自动降级为等距 SVG 视图 |
| 图表 | ECharts 5.5 |

前后端分离、单端口部署：Express 同时托管静态页、REST 接口与 WebSocket，源目录与数据库文件不对外暴露。

## 快速开始

```bash
git clone <你的仓库地址> && cd gt-mall
npm install
npm start                 # 默认 3000；PORT=8080 npm start 可改端口
```

打开 <http://localhost:3000>，状态页 <http://localhost:3000/status.html>。
首次启动自动建表、建索引，并在空库时导入种子数据（4 楼层 / 72 商户 / 242 产品 / 201 节点 / 65 设施 / 3 个演示账号）。删除 `data/gt-mall.db*` 即回到初始状态。

> **Windows 上 `npm install` 报 `gyp ERR! find VS`？**
> `better-sqlite3` 默认尝试本地编译，机器上没有 Visual Studio 就会失败。直接取预编译二进制即可（Node 22 对应 ABI 127）：
>
> ```bash
> npm install --ignore-scripts
> curl -L -o bs.tar.gz https://registry.npmmirror.com/-/binary/better-sqlite3/v11.10.0/better-sqlite3-v11.10.0-node-v127-win32-x64.tar.gz
> tar -xzf bs.tar.gz -C node_modules/better-sqlite3
> ```

环境变量（均可选）：

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | 3000 | 监听端口 |
| `TRUST_PROXY` | 未设置 | 部署在可信反向代理后才设为 `1`，否则不读 `X-Forwarded-For`（防伪造来源绕过限流） |
| `GT_LLM_ENABLED` | 未设置 | 设为 `1` 且请求头携带 `x-llm-key` 时，助手在本地规则无结果后调用大模型；密钥不落库 |

## 自检

```bash
npm start                     # 另开一个终端
BASE=http://127.0.0.1:3000 npm test
```

34 项接口与 WebSocket 用例：健康检查、首屏数据、鉴权（无令牌 401 / 错令牌 401 / 顾客角色 403）、商户增删改查、跨层与同层路径、路径落库与服务端复算、定位上报、人工录入、配置发布与非法参数拒绝、账号审计、库自检（14 表 13 索引 + WAL）、助手五类意图与复合问句、WS 建连快照与无令牌 4401。测试结束自动删除临时数据。

## 目录结构

```
index.html              前端单文件产物（暗夜主题，部署入口）
status.html             系统状态与自检页（管理员）
server/
  server.js             入口：安全头、限流、静态白名单、路由挂载、WS 心跳、清理任务
  auth.js               登录、HMAC-SHA256 令牌、sessions 落库、角色中间件、写限流
  pwd.js                scrypt 加盐派生与定时安全比较
  db.js                 建表（14 表 / 13 索引）、种子导入、内存缓存、字段映射
  sim.js                泊松到达 + M/M/c(Erlang-C) 仿真、单事务 UPSERT、广播
  routes/
    auth.js             登录 / 登出 / 会话
    data.js             首屏、商户与产品、平面图、拓扑、统计
    route.js            服务端 A*（导出 plan() 供路径复算）
    telemetry.js        定位上报、路径记录与一致性校验
    simulation.js       数据源、演示时钟、参数、人工录入、发布
    assistant.js        导览助手（本地意图识别）
    admin.js            账号、审计、发布校验、库自检
test/api.test.js        34 项接口与推送用例
data/seed.json          种子快照
data/base.html          前端重建底板
theme.css               主题变量层
chartdark.js            前端增强层（图表暗色化、视图标记）
build.sh / inject.py / patch3d.py / patch_views.py   前端重建流水线
```

## 实现要点

**A\* 路径规划**　室内空间抽象为「节点 + 边」：店铺门口、走廊交叉点、电梯、扶梯、卫生间、出入口、服务台、公共设施共 8 类、201 个节点。

- 评估函数 `f(n) = g(n) + h(n)`，`h` 取水平欧氏距离 + 垂直层高换算，可采纳因而保证最优
- 水平边权重＝欧氏距离；垂直边权重＝层高 4.5m × 时间系数（电梯 0.8 < 扶梯 1.0），跨层搜索先只允许电梯边，无解再回退混合模式
- 结果按楼层分段返回，前端分层播放动画；浏览器端用二叉堆实现开放表，服务端 `plan()` 用顺序表便于复算
- 200 次随机起终点调用均值约 0.12 ms（500 ms 指标下几乎可忽略）

**客流仿真**　服务端每 30 秒推进一次：泊松过程生成到达（小期望 Knuth 乘法、大期望正态近似），Erlang-C 求 M/M/c 稳态排队长度，按 Little 公式 `Wq = Lq / λ` 换算等位分钟，72 条状态在一个事务内 `UPSERT` 落库，再向所有在线客户端广播全量快照。

**实时通道**　`/ws` 建连需携带会话令牌（否则 `close(4401)`），建连立即补发一帧快照避免首屏空窗；协议层 30 s ping + 应用层 25 s 心跳，客户端 75 s 无消息主动断开，按 1/2/4/8 s 指数退避重连（上限 30 s）。

**安全**　scrypt 加盐派生 + `timingSafeEqual`；HMAC-SHA256 令牌写库可吊销，普通会话 30 分钟、记住登录 7 天；连续 5 次输错锁定 60 秒；写接口按来源 IP 120 次/分钟滑动窗口限流（实测第 121 次返回 429）；全部 SQL 为预编译参数化；请求体 6MB、平面图 4MB；统一 `nosniff` / `SAMEORIGIN` / `strict-origin-when-cross-origin` 响应头；登录与写操作写审计表，位置与路径记录 24 小时定时清理。

## 数据模型

14 张表、13 个索引（明细见 `server/db.js`）：

`merchants` `products` `realtime_status` `floors` `nodes` `positions` `path_history` `config` `users` `sessions` `audit_logs` `flow_samples` `categories` `facilities`

每张表采用「核心字段建列 + 扩展属性存 JSON」的方式，兼顾查询与结构演进；`realtime_status` 以 `merchant_id` 为主键，天然保证每店一条最新记录。

## 已知限制

- **客流数据是仿真值**，基于排队论生成，反映规律而非真实经营状况；接口预留 `data_source`（simulation / device / manual）与设备上报入口，真实部署可平滑切换
- **室内定位是手动选点 + 扫码**，精度有限；真实部署可升级为蓝牙信标或 WiFi 指纹
- **三维模型是程序化生成的简化几何体**，非精细建模
- 无 WebGL 的环境（部分虚拟机、远程桌面）会自动降级为等距 SVG 视图，功能不受影响但非真三维
- 未在真实商场的高并发、多终端环境下做过压力验证

## 许可证

[MIT](LICENSE)

