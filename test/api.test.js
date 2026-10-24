'use strict';
/* 接口与实时推送自检：node test/api.test.js
 * 覆盖健康检查、首屏、鉴权、商户增删改查、路径、记录、定位、仿真、发布、
 * 账号审计、库自检、助手与 WebSocket 推送。测试数据在结束时自动清理。 */
const assert = require('assert');
const crypto = require('crypto');
const WebSocket = require('ws');
const { db } = require('../server/db');
const pwd = require('../server/pwd');

const BASE = process.env.BASE || `http://127.0.0.1:${process.env.PORT || 3000}`;
const WS = BASE.replace(/^http/, 'ws') + '/ws';

let pass = 0;
const fails = [];
let token = '';
let guestToken = '';

/* 源码不保存明文口令，自检在本地库创建一次性账号再登录 */
const TEST_PWD = 'T' + crypto.randomBytes(12).toString('base64url') + '1!';
const TEST_ADMIN = '__test_admin';
const TEST_GUEST = '__test_guest';

function resetUser(username, role) {
  db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username = ?)').run(username);
  db.prepare('DELETE FROM users WHERE username = ?').run(username);
  const { salt, hash } = pwd.hashNew(TEST_PWD);
  db.prepare(`INSERT INTO users (username,name,role,pwd_hash,salt,status,created_at)
              VALUES (?,?,?,?,?,'active',?)`).run(username, username, role, hash, salt, Date.now());
}

async function call(method, path, body, useToken = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (useToken && token) headers['x-admin-token'] = token;
  const res = await fetch(BASE + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch (e) { json = { raw: text }; }
  return { status: res.status, json, size: Buffer.byteLength(text) };
}

async function check(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
    console.log(`  ✗ ${name}  → ${e.message}`);
  }
}

function near(actual, expect, tolerance, label) {
  assert.ok(Math.abs(actual - expect) <= tolerance, `${label} 期望 ≈${expect}，实际 ${actual}`);
}

(async function run() {
  console.log(`\n接口自检 → ${BASE}\n`);
  if (!/127\.0\.0\.1|localhost/.test(BASE)) throw new Error('自检需与 server 同机运行（本地库创建一次性账号）');
  resetUser(TEST_ADMIN, 'admin');
  resetUser(TEST_GUEST, 'guest');

  /* ---------------- 健康与首屏 ---------------- */
  let bootSizeKB = 0;
  await check('GET /api/health 返回 200 与运行时长', async () => {
    const r = await call('GET', '/api/health', undefined, false);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.ok, true);
    assert.ok(typeof r.json.uptime === 'number');
  });

  await check('POST /api/auth/login 管理员登录签发令牌', async () => {
    const r = await call('POST', '/api/auth/login', { username: TEST_ADMIN, password: TEST_PWD }, false);
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.token && r.json.token.length > 40);
    token = r.json.token;
    const g = await call('POST', '/api/auth/login', { username: TEST_GUEST, password: TEST_PWD }, false);
    assert.strictEqual(g.status, 200);
    guestToken = g.json.token;
  });

  await check('GET /api/bootstrap 返回 72 商户 / 242 产品 / 201 节点', async () => {
    const r = await call('GET', '/api/bootstrap');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.merchants.length, 72);
    assert.strictEqual(r.json.products.length, 242);
    assert.strictEqual(r.json.nodes.length, 201);
    assert.strictEqual(r.json.facilities.length, 65);
    bootSizeKB = Math.round(r.size / 1024);
  });

  /* ---------------- 鉴权 ---------------- */
  await check('POST /api/merchants 无令牌返回 401', async () => {
    const r = await call('POST', '/api/merchants', { name: '越权测试店' }, false);
    assert.strictEqual(r.status, 401);
  });

  await check('POST /api/merchants 错误令牌返回 401', async () => {
    const real = token;
    token = 'bad.token';
    const r = await call('POST', '/api/merchants', { name: '越权测试店' });
    token = real;
    assert.strictEqual(r.status, 401);
  });

  await check('POST /api/merchants 顾客角色返回 403', async () => {
    const real = token;
    token = guestToken;
    const r = await call('POST', '/api/merchants', { name: '越权测试店' });
    const s1 = await call('POST', '/api/simulation/source', { dataSource: 'manual' });
    const s2 = await call('POST', '/api/simulation/params', { intervalSec: 30 });
    const s3 = await call('POST', '/api/simulation/clock', { minutes: 600 });
    token = real;
    assert.strictEqual(r.status, 403);
    assert.strictEqual(s1.status, 403);
    assert.strictEqual(s2.status, 403);
    assert.strictEqual(s3.status, 403);
  });

  /* ---------------- 商户 CRUD ---------------- */
  let tempId = null;
  await check('POST /api/merchants 返回 201 并生成拓扑节点', async () => {
    const r = await call('POST', '/api/merchants', {
      name: '自检临时商铺', category: '零售', floorNo: 1, floorLabel: '1F',
      x: 30, z: 30, w: 8, d: 8, capacity: 40, openTime: '10:00', closeTime: '21:00',
      avgPrice: 60, areaCode: 'B 区',
    });
    assert.strictEqual(r.status, 201);
    tempId = r.json.data.id;
    const t = await call('GET', '/api/topology');
    assert.ok(t.json.nodes.some((n) => n.code === 'shop_' + tempId), '缺少 shop_ 节点');
  });

  await check('PUT /api/merchants/{id} 名称与容量即时生效', async () => {
    const r = await call('PUT', `/api/merchants/${tempId}`, {
      name: '自检临时商铺（改）', category: '零售', floorNo: 1, floorLabel: '1F',
      x: 30, z: 30, w: 8, d: 8, capacity: 55, openTime: '10:00', closeTime: '21:00',
      avgPrice: 60, areaCode: 'B 区',
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.data.name, '自检临时商铺（改）');
    assert.strictEqual(r.json.data.capacity, 55);
  });

  await check('GET /api/merchants?keyword= 命中 1 条', async () => {
    const r = await call('GET', '/api/merchants?keyword=' + encodeURIComponent('星巴克'));
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.total, 1);
  });

  await check('GET /api/merchants?floor= 按楼层过滤正确', async () => {
    const r = await call('GET', '/api/merchants?floor=-1');
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.data.every((m) => m.floorNo === -1));
    assert.ok(r.json.total > 0);
  });

  await check('GET /api/merchants/{id} 返回详情与特色产品', async () => {
    const list = await call('GET', '/api/merchants?keyword=' + encodeURIComponent('星巴克'));
    const id = list.json.data[0].id;
    const r = await call('GET', `/api/merchants/${id}`);
    assert.strictEqual(r.status, 200);
    assert.ok(Array.isArray(r.json.data.products));
    assert.ok(r.json.data.products.length > 0);
  });

  /* ---------------- 路径规划 ---------------- */
  let routeMs = 0;
  let routeDistance = 0;
  await check('POST /api/route 跨楼层返回分段路径', async () => {
    const shop1 = await call('GET', '/api/merchants?floor=1');
    const shop3 = await call('GET', '/api/merchants?floor=3');
    const t0 = Date.now();
    const r = await call('POST', '/api/route', {
      startNode: 'shop_' + shop1.json.data[0].id,
      endNode: 'shop_' + shop3.json.data[0].id,
    });
    routeMs = Date.now() - t0;
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.data.segments.length >= 2, '跨层路径应至少两段');
    assert.ok(r.json.data.distance > 0);
    assert.ok(r.json.data.durationMs > 0);
    assert.ok(r.json.data.path.some((c) => c.indexOf('elevator') === 0), '跨层应优先电梯');
    assert.strictEqual(r.json.data.mode, 'elevator-first');
    routeDistance = r.json.data.distance;

    /* B1 ↔ 1F 只隔一层，不能按 floorNo 差算成 2 层 */
    const b1 = await call('GET', '/api/merchants?floor=-1');
    const up = await call('POST', '/api/route', {
      startNode: 'shop_' + b1.json.data[0].id,
      endNode: 'shop_' + shop1.json.data[0].id,
    });
    assert.strictEqual(up.status, 200);
    assert.strictEqual(up.json.data.verticalFloors, 1);
  });

  await check('POST /api/route 同层跨楼层数为 0', async () => {
    const list = await call('GET', '/api/merchants?floor=2');
    const a = list.json.data[0].id;
    const b = list.json.data[1].id;
    const r = await call('POST', '/api/route', { startNode: 'shop_' + a, endNode: 'shop_' + b });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.data.verticalFloors, 0);
  });

  await check('POST /api/route 起终点相同返回 400', async () => {
    const list = await call('GET', '/api/merchants?floor=1');
    const a = list.json.data[0].id;
    const r = await call('POST', '/api/route', { startNode: 'shop_' + a, endNode: 'shop_' + a });
    assert.strictEqual(r.status, 400);
  });

  await check('POST /api/route 不存在节点返回 400', async () => {
    const r = await call('POST', '/api/route', { startNode: 'shop_999999', endNode: 'shop_1000' });
    assert.strictEqual(r.status, 400);
  });

  /* ---------------- 记录与定位 ---------------- */
  await check('POST /api/path-history 落库且复算距离一致', async () => {
    const shop1 = await call('GET', '/api/merchants?floor=1');
    const shop3 = await call('GET', '/api/merchants?floor=3');
    const rt = await call('POST', '/api/route', {
      startNode: 'shop_' + shop1.json.data[0].id,
      endNode: 'shop_' + shop3.json.data[0].id,
    });
    const d = rt.json.data;
    const r = await call('POST', '/api/path-history', {
      startNode: d.path[0], endNode: d.path[d.path.length - 1],
      points: d.segments, distance: d.distance, durationMs: d.durationMs,
      floors: d.segments.map((s) => s.floorNo),
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.verify.consistent, true);
    assert.ok(r.json.data.id > 0);
  });

  await check('POST /api/path-history 距离偏差超阈值时标记不一致', async () => {
    const r = await call('POST', '/api/path-history', {
      startNode: 'shop_1000', endNode: 'shop_1001',
      points: [{ floorNo: 1, points: [{ x: 0, z: 0 }, { x: 10, z: 0 }] }],
      distance: 40, durationMs: 1000, floors: [1],
    });
    assert.strictEqual(r.json.verify.consistent, false);
  });

  await check('POST /api/positions 写入定位记录', async () => {
    const r = await call('POST', '/api/positions', {
      userId: 'test-runner', floorNo: 1, x: 24, z: 21, locateType: 'manual', accuracy: '±5 米',
    });
    assert.strictEqual(r.status, 200);
  });

  /* ---------------- 仿真 ---------------- */
  await check('POST /api/simulation/manual 人工录入生效', async () => {
    await call('POST', '/api/simulation/source', { dataSource: 'manual' });
    const r = await call('POST', '/api/simulation/manual', { merchantId: tempId, current: 12, queue: 3 });
    assert.strictEqual(r.status, 200);
    await call('POST', '/api/simulation/tick', {});
    const m = await call('GET', `/api/merchants/${tempId}`);
    assert.strictEqual(m.json.data.currentCount, 12);
    assert.strictEqual(m.json.data.queueCount, 3);
    assert.strictEqual(m.json.data.dataSource, 'manual');

    /* 设备上报同样不被仿真覆盖，且来源标记为 device */
    await call('POST', '/api/simulation/source', { dataSource: 'device' });
    const d = await call('POST', '/api/device', { merchantId: tempId, current: 8, queue: 1 });
    assert.strictEqual(d.status, 200);
    await call('POST', '/api/simulation/tick', {});
    const m2 = await call('GET', `/api/merchants/${tempId}`);
    assert.strictEqual(m2.json.data.currentCount, 8);
    assert.strictEqual(m2.json.data.dataSource, 'device');

    await call('POST', '/api/simulation/source', { dataSource: 'simulation' });
  });

  await check('POST /api/simulation/publish 合法参数生效', async () => {
    const r = await call('POST', '/api/simulation/publish', { params: { intervalSec: 30, lambdaLunch: 130 } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.params.lambdaLunch, 130);
  });

  await check('POST /api/simulation/publish 非法参数被拒', async () => {
    const r = await call('POST', '/api/simulation/publish', { params: { intervalSec: 1 } });
    assert.strictEqual(r.status, 400);
    assert.ok(/5-30/.test(r.json.error));
  });

  await check('POST /api/simulation/clock 越界被拒', async () => {
    const r = await call('POST', '/api/simulation/clock', { minutes: 1500 });
    assert.strictEqual(r.status, 400);
  });

  /* ---------------- 统计与拓扑 ---------------- */
  await check('GET /api/stats/summary 汇总与商户数一致', async () => {
    const r = await call('GET', '/api/stats/summary');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.merchants, 73);   // 72 + 自检临时商铺
    assert.ok(r.json.current > 0);
    assert.ok(r.json.byFloor && Object.keys(r.json.byFloor).length >= 4);
  });

  await check('GET /api/topology 返回节点、设施与楼层', async () => {
    const r = await call('GET', '/api/topology');
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.nodes.length >= 201);
    assert.strictEqual(r.json.facilities.length, 65);
    assert.strictEqual(r.json.floors.length, 4);

    /* 节点与邻接可编辑：新增 → 改坐标/邻接 → 删除，反向边自动维护 */
    const code = 'test_node_' + Date.now();
    const add = await call('POST', '/api/nodes', { code, type: 'cross', floorNo: 1, x: 50, z: 30, links: ['cross_1_48_21'] });
    assert.strictEqual(add.status, 201);
    const upd = await call('PUT', `/api/nodes/${code}`, { x: 51, z: 31, links: ['cross_1_48_21', 'cross_1_48_42'] });
    assert.strictEqual(upd.status, 200);
    const topo = await call('GET', '/api/topology');
    assert.ok(topo.json.nodes.find((n) => n.code === 'cross_1_48_42').link.indexOf(code) >= 0, '缺少反向邻接边');
    const del = await call('DELETE', `/api/nodes/${code}`);
    assert.strictEqual(del.status, 200);

    /* 楼层 3–5 可配置：新增 4F 后删除 */
    const fa = await call('POST', '/api/floors', { no: 4, name: '4F 四层', label: '4F', title: '自检' });
    assert.strictEqual(fa.status, 201);
    const t5 = await call('GET', '/api/topology');
    assert.strictEqual(t5.json.floors.length, 5);
    const fd = await call('DELETE', '/api/floors/4');
    assert.strictEqual(fd.status, 200);
  });

  /* ---------------- 账号与审计 ---------------- */
  await check('GET /api/admin/users 返回演示账号且不含口令摘要', async () => {
    const r = await call('GET', '/api/admin/users');
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.list.length >= 3);
    assert.ok(['admin', 'ops', 'guest'].every((u) => r.json.list.some((x) => x.username === u)));
    assert.ok(r.json.list.every((u) => !('pwd_hash' in u) && !('salt' in u)));
  });

  await check('GET /api/admin/logs 记录登录与写操作', async () => {
    const r = await call('GET', '/api/admin/logs?limit=50');
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.list.length > 0);
    assert.ok(r.json.list.some((l) => l.action === '登录'));
  });

  await check('GET /api/admin/db-stats 返回 14 表 13 索引与 WAL', async () => {
    const r = await call('GET', '/api/admin/db-stats');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.tableCount, 14);
    assert.strictEqual(r.json.indexCount, 13);
    assert.strictEqual(String(r.json.journal).toLowerCase(), 'wal');
  });

  /* ---------------- 助手 ---------------- */
  const pos = { userPos: { floorNo: 1, x: 24, z: 21 } };
  await check('助手：业态 + 不排队查询返回卡片', async () => {
    const r = await call('POST', '/api/assistant/chat', Object.assign({ message: '有没有不用排队的餐厅' }, { context: pos }));
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.data.cards.length > 0);
    assert.ok(r.json.data.cards.length <= 3);
    assert.ok(r.json.data.cards.every((c) => c.category === '餐饮'), '“餐厅”应归一到餐饮');

    const named = await call('POST', '/api/assistant/chat', { message: '带我去海底捞', context: pos });
    assert.ok(named.json.data.cards.length > 0);
    assert.ok(/海底捞/.test(named.json.data.cards[0].name), '指定商户未命中');
  });

  await check('助手：设施查询按距离排序', async () => {
    const r = await call('POST', '/api/assistant/chat', { message: '最近的卫生间在哪', context: pos });
    assert.ok(r.json.data.cards.length > 0);
    assert.ok(/卫生间/.test(r.json.data.cards[0].name));
  });

  await check('助手：复合问句拆成两个子任务', async () => {
    const r = await call('POST', '/api/assistant/chat', { message: '先吃饭再看电影', context: pos });
    assert.ok(r.json.data.reply.length > 20);
    assert.ok(r.json.data.cards.length > 0);
    const cats = r.json.data.cards.map((c) => c.category);
    assert.ok(cats.indexOf('餐饮') >= 0 && cats.indexOf('娱乐') >= 0, '两段意图未分别命中餐饮/娱乐');
  });

  await check('助手：商场概况返回楼层与店铺数', async () => {
    const r = await call('POST', '/api/assistant/chat', { message: '这个商场有多少家店', context: {} });
    assert.ok(/4 层/.test(r.json.data.reply));
    assert.ok(/家店铺/.test(r.json.data.reply));
  });

  /* ---------------- WebSocket ---------------- */
  await check('WS 建连下发 connect 与首帧快照', async () => {
    const got = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`);
      const seen = [];
      const timer = setTimeout(() => { ws.close(); resolve(seen); }, 4000);
      ws.on('message', (raw) => {
        const m = JSON.parse(String(raw));
        seen.push(m.type);
        if (seen.indexOf('connect') >= 0 && seen.indexOf('realtime.update') >= 0) {
          clearTimeout(timer); ws.close(); resolve(seen);
        }
      });
      ws.on('error', (e) => { clearTimeout(timer); reject(e); });
    });
    assert.ok(got.indexOf('connect') >= 0, '缺少 connect');
    assert.ok(got.indexOf('realtime.update') >= 0, '缺少首帧快照');
  });

  await check('WS 无令牌连接被拒', async () => {
    const code = await new Promise((resolve) => {
      const ws = new WebSocket(WS);
      ws.on('close', (c) => resolve(c));
      ws.on('error', () => resolve(-1));
      setTimeout(() => resolve(0), 3000);
    });
    assert.ok(code !== 0, '未在超时内关闭');
  });

  /* ---------------- 清理 ---------------- */
  await check('DELETE /api/merchants/{id} 级联清理产品与邻接边', async () => {
    const r = await call('DELETE', `/api/merchants/${tempId}`);
    assert.strictEqual(r.status, 200);
    const t = await call('GET', '/api/topology');
    assert.ok(!t.json.nodes.some((n) => n.code === 'shop_' + tempId), '节点未清理');
    const dangling = t.json.nodes.reduce((n, x) => n + (x.link || []).filter((c) => !t.json.nodes.some((y) => y.code === c)).length, 0);
    assert.strictEqual(dangling, 0, '存在悬挂邻接边');
  });

  /* ---------------- 清理一次性账号 ---------------- */
  db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username IN (?,?))').run(TEST_ADMIN, TEST_GUEST);
  db.prepare('DELETE FROM users WHERE username IN (?,?)').run(TEST_ADMIN, TEST_GUEST);

  /* ---------------- 汇总 ---------------- */
  console.log('');
  console.log(`  通过 ${pass} 项，失败 ${fails.length} 项`);
  if (bootSizeKB) console.log(`  首屏数据约 ${bootSizeKB} KB，跨层路径往返 ${routeMs} ms（距离 ${routeDistance} 米）`);
  if (fails.length) {
    console.log('\n失败明细：');
    fails.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => {
  console.error('测试运行异常：', e);
  process.exit(1);
});
