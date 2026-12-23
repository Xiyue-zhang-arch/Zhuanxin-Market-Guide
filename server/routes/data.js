'use strict';
/* 基础数据路由：首屏数据、商户与产品、平面图、拓扑、统计 */
const express = require('express');
const { db, cache, rebuildCache, rowToMerchant, rowToProduct, readConfig, writeConfig, version } = require('../db');
const { requireAuth, requireRole, audit, readToken, sessionOf } = require('../auth');

const router = express.Router();

/* 首屏响应缓存：同一用户 1 秒内复用已序列化的 JSON，降低 387KB 响应的序列化开销 */
const bootCache = new Map();

/* ---------------------------------------------------- 首屏 */
router.get('/bootstrap', requireAuth, (req, res) => {
  const rt = {};
  db.prepare('SELECT * FROM realtime_status').all().forEach((r) => {
    rt[r.merchant_id] = {
      currentCount: r.current_count, queueCount: r.queue_count, waitMinutes: r.wait_minutes,
      capacity: r.capacity, rho: r.rho, saturated: !!r.saturated, full: !!r.full,
      dataSource: r.data_source, lastUpdate: r.last_update_time,
    };
  });
  const plans = {};
  db.prepare('SELECT floor_no, plan_image FROM floors WHERE plan_image IS NOT NULL').all()
    .forEach((f) => { plans[f.floor_no] = f.plan_image; });

  const cacheKey = `${req.user.username}|${version()}`;
  const hit = bootCache.get(cacheKey);
  if (hit && Date.now() - hit.ts < 1000) {
    return res.type('application/json').send(hit.body);
  }

  const payload = {
    ok: true,
    layout: cache.layout,
    floors: cache.floors,
    categories: cache.categories,
    merchants: cache.merchants,
    products: db.prepare('SELECT * FROM products ORDER BY id').all().map(rowToProduct).filter(p=>req.user.role==="admin"||!p.hidden),
    facilities: cache.facilities,
    nodes: cache.nodes,
    realtime: rt,
    floorPlans: plans,
    config: readConfig('config', { dataSource: 'simulation', clockMinutes: 600, intervalSec: 30 }),
    user: require('../auth').userView(req.user),
    pathHistory: db.prepare(`SELECT * FROM path_history WHERE user_key = ? ORDER BY id DESC LIMIT 20`).all(`web-${req.user.username}`).map((r) => ({
      id: r.id, startNode: r.start_node, endNode: r.end_node,
      points: r.points ? JSON.parse(r.points) : [], distance: r.distance,
      durationMs: r.duration_ms, floors: r.floors ? JSON.parse(r.floors) : [], ts: r.created_at,
    })),
    simParams: readConfig('sim', cache.sim),
  };
  const body = JSON.stringify(payload);
  bootCache.set(cacheKey, { body, ts: Date.now() });
  if (bootCache.size > 300) bootCache.clear();
  res.type('application/json').send(body);
});

/* ---------------------------------------------------- 商户 */
router.get('/merchants', requireAuth, (req, res) => {
  const { floor, category, keyword } = req.query;
  const kw = String(keyword || '').trim();
  const list = cache.merchants.filter((m) => {
    if (floor !== undefined && floor !== '' && String(m.floorNo) !== String(floor)) return false;
    if (category && category !== '全部' && m.category !== category) return false;
    if (kw && m.name.indexOf(kw) < 0) return false;
    return true;
  });
  res.json({ ok: true, total: list.length, data: list });
});

router.get('/merchants/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const m = cache.merchantById.get(id);
  if (!m) return res.status(404).json({ ok: false, error: '商户不存在' });
  const products = db.prepare('SELECT * FROM products WHERE merchant_id = ?').all(id).map(rowToProduct).filter(p=>req.user.role==="admin"||!p.hidden);
  res.json({ ok: true, data: Object.assign({}, m, { products }) });
});

function merchantRow(m) {
  const now = Date.now();
  return {
    id: m.id, name: m.name, category: m.category || null, floor_no: m.floorNo,
    floor_label: m.floorLabel || null, area_code: m.areaCode || null,
    rect: m.rect ? JSON.stringify(m.rect) : null,
    x: m.x, z: m.z, w: m.w, d: m.d, area: m.area || null,
    door: m.door ? JSON.stringify(m.door) : null,
    open_time: m.openTime || null, close_time: m.closeTime || null,
    avg_price: m.avgPrice || null, capacity: m.capacity || null,
    heat: m.heat != null ? m.heat : null, rating: m.rating != null ? m.rating : null,
    region_points: m.region ? JSON.stringify(m.region) : null,
    data: JSON.stringify(m), updated_at: now,
  };
}

router.post('/merchants', requireRole('admin'), (req, res) => {
  const m = req.body || {};
  if (!m.name) return res.status(400).json({ ok: false, error: '商户名称不能为空' });
  const next = db.prepare('SELECT COALESCE(MAX(id), 1000) + 1 AS id FROM merchants').get().id;
  m.id = Number(m.id) || next;
  const row = merchantRow(m);
  db.prepare(`INSERT INTO merchants
    (id,name,category,floor_no,floor_label,area_code,rect,x,z,w,d,area,door,open_time,close_time,
     avg_price,capacity,heat,rating,current_count,queue_count,wait_minutes,full,data_source,
     region_points,data,updated_at)
    VALUES (@id,@name,@category,@floor_no,@floor_label,@area_code,@rect,@x,@z,@w,@d,@area,@door,
     @open_time,@close_time,@avg_price,@capacity,@heat,@rating,0,0,0,0,'simulation',
     @region_points,@data,@updated_at)`).run(row);

  db.prepare(`INSERT OR REPLACE INTO realtime_status
    (merchant_id,current_count,queue_count,capacity,wait_minutes,rho,saturated,full,data_source,last_update_time)
    VALUES (?,0,0,?,0,0,0,0,'simulation',?)`).run(m.id, m.capacity || 20, Date.now());

  /* 为新增商户建立店铺拓扑节点，并接入同楼层最近的走廊节点（双向边） */
  const sameFloor = cache.nodes.filter((n) => n.type === 'cross' && n.floorNo === m.floorNo);
  if (sameFloor.length) {
    const nearest = sameFloor
      .map((n) => ({ n, d: Math.hypot(n.x - m.x, n.z - m.z) }))
      .sort((a, b) => a.d - b.d)[0].n;
    const code = 'shop_' + m.id;
    const nodeData = { code, type: 'shop', floorNo: m.floorNo, x: m.x, z: m.z, link: [nearest.code] };
    db.prepare(`INSERT OR REPLACE INTO nodes (code,type,floor_no,x,z,links,data,updated_at)
                VALUES (?,?,?,?,?,?,?,?)`)
      .run(code, 'shop', m.floorNo, m.x, m.z, JSON.stringify([nearest.code]),
        JSON.stringify(nodeData), Date.now());
    const back = JSON.parse(db.prepare('SELECT links FROM nodes WHERE code = ?').get(nearest.code).links);
    if (back.indexOf(code) < 0) back.push(code);
    db.prepare('UPDATE nodes SET links = ?, updated_at = ? WHERE code = ?')
      .run(JSON.stringify(back), Date.now(), nearest.code);
  }

  rebuildCache();
  audit(req.user, '新增商户', m.name, String(m.id), req.ip);
  res.status(201).json({ ok: true, data: cache.merchantById.get(m.id) });
});

router.put('/merchants/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const m = Object.assign({}, req.body, { id });
  if (!cache.merchantById.has(id)) return res.status(404).json({ ok: false, error: '商户不存在' });
  const row = merchantRow(m);
  db.prepare(`UPDATE merchants SET
    name=@name, category=@category, floor_no=@floor_no, floor_label=@floor_label, area_code=@area_code,
    rect=@rect, x=@x, z=@z, w=@w, d=@d, area=@area, door=@door, open_time=@open_time,
    close_time=@close_time, avg_price=@avg_price, capacity=@capacity, heat=@heat, rating=@rating,
    region_points=@region_points, data=@data, updated_at=@updated_at
    WHERE id=@id`).run(row);

  // 同步更新店铺拓扑节点的楼层与坐标
  const code = 'shop_' + id;
  const node = db.prepare('SELECT * FROM nodes WHERE code = ?').get(code);
  if (node) {
    const data = JSON.parse(node.data);
    Object.assign(data, { floorNo: m.floorNo, x: m.x, z: m.z });
    db.prepare('UPDATE nodes SET floor_no=?, x=?, z=?, data=?, updated_at=? WHERE code=?')
      .run(m.floorNo, m.x, m.z, JSON.stringify(data), Date.now(), code);
  }

  rebuildCache();
  audit(req.user, '修改商户', m.name, String(id), req.ip);
  res.json({ ok: true, data: cache.merchantById.get(id) });
});

router.delete('/merchants/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const m = cache.merchantById.get(id);
  if (!m) return res.status(404).json({ ok: false, error: '商户不存在' });

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM products WHERE merchant_id = ?').run(id);
    db.prepare('DELETE FROM realtime_status WHERE merchant_id = ?').run(id);
    db.prepare('DELETE FROM merchants WHERE id = ?').run(id);
    // 清理悬挂邻接边：移除所有指向该店铺节点的 link
    const code = 'shop_' + id;
    db.prepare('SELECT code, links FROM nodes').all().forEach((n) => {
      const links = JSON.parse(n.links);
      if (links.indexOf(code) >= 0) {
        db.prepare('UPDATE nodes SET links = ?, updated_at = ? WHERE code = ?')
          .run(JSON.stringify(links.filter((c) => c !== code)), Date.now(), n.code);
      }
    });
    db.prepare('DELETE FROM nodes WHERE code = ?').run(code);
  });
  tx();
  rebuildCache();
  audit(req.user, '删除商户', m.name, String(id), req.ip);
  res.json({ ok: true });
});

/* ---------------------------------------------------- 产品 */
router.post('/products', requireRole('admin'), createProduct);
function createProduct(req,res)  {
  const p = req.body || {};
  if (!p.productName) return res.status(400).json({ ok: false, error: '产品名称不能为空' });
  p.id = Number(p.id) || db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM products').get().id;
  db.prepare(`INSERT INTO products
    (id,merchant_id,product_name,price,original_price,is_discounted,is_signature,category,image_url,data,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    p.id, p.merchantId || null, p.productName, p.price || null, p.originalPrice || null,
    p.isDiscounted ? 1 : 0, p.isSignature ? 1 : 0, p.category || null, p.imageUrl || null,
    JSON.stringify(p), Date.now()
  );
  audit(req.user, '新增产品', p.productName, String(p.id), req.ip);
  res.status(201).json({ ok: true, data: p });
}
router.put('/products/:id', requireRole('admin'), updateProduct);
function updateProduct(req,res)  {
  const id = Number(req.params.id);
  const p = Object.assign({}, req.body, { id });
  db.prepare(`UPDATE products SET merchant_id=?, product_name=?, price=?, original_price=?,
    is_discounted=?, is_signature=?, category=?, image_url=?, data=?, updated_at=? WHERE id=?`).run(
    p.merchantId || null, p.productName, p.price || null, p.originalPrice || null,
    p.isDiscounted ? 1 : 0, p.isSignature ? 1 : 0, p.category || null, p.imageUrl || null,
    JSON.stringify(p), Date.now(), id
  );
  audit(req.user, '修改产品', p.productName, String(id), req.ip);
  res.json({ ok: true, data: p });
}
router.delete('/products/:id', requireRole('admin'), (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(Number(req.params.id));
  audit(req.user, '删除产品', '', req.params.id, req.ip);
  res.json({ ok: true });
});

/* ---------------------------------------------------- 楼层平面图 */
router.put('/floors/:no/plan', requireRole('admin'), (req, res) => {
  const dataUrl = (req.body && req.body.dataUrl) || '';
  if (dataUrl.length > 4 * 1024 * 1024) {
    return res.status(413).json({ ok: false, error: '平面图不得超过 4MB' });
  }
  db.prepare('UPDATE floors SET plan_image = ?, updated_at = ? WHERE floor_no = ?')
    .run(dataUrl || null, Date.now(), Number(req.params.no));
  rebuildCache();
  audit(req.user, '上传平面图', `${req.params.no}F`, `${Math.round(dataUrl.length / 1024)}KB`, req.ip);
  res.json({ ok: true });
});

router.delete('/floors/:no/plan', requireRole('admin'), (req, res) => {
  db.prepare('UPDATE floors SET plan_image = NULL, updated_at = ? WHERE floor_no = ?')
    .run(Date.now(), Number(req.params.no));
  rebuildCache();
  audit(req.user, '清除平面图', `${req.params.no}F`, '', req.ip);
  res.json({ ok: true });
});

/* ---------------------------------------------------- 拓扑 */
router.get('/topology', requireAuth, (req, res) => {
  res.json({ ok: true, nodes: cache.nodes, facilities: cache.facilities, floors: cache.floors });
});

/* ---------------------------------------------------- 统计 */
router.get('/stats/summary', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT m.floor_no, m.category, r.current_count, r.queue_count, r.full
                           FROM realtime_status r JOIN merchants m ON m.id = r.merchant_id`).all();
  let current = 0, queue = 0, full = 0;
  const byFloor = {};
  const byCategory = {};
  rows.forEach((r) => {
    current += r.current_count;
    queue += r.queue_count;
    if (r.full) full += 1;
    byFloor[r.floor_no] = (byFloor[r.floor_no] || 0) + r.current_count;
    byCategory[r.category] = (byCategory[r.category] || 0) + r.current_count;
  });
  res.json({
    ok: true,
    current, queue, full,
    merchants: cache.merchants.length,
    avgWait: (() => {
      const w = db.prepare('SELECT AVG(wait_minutes) AS a FROM realtime_status').get().a || 0;
      return Math.round(w * 10) / 10;
    })(),
    byFloor, byCategory,
  });
});

/* ---------------------------------------------------- 楼层管理（3–5 层可配置） */
function floorPayload(body) {
  const no = Number(body.no);
  const name = String(body.name || '').trim();
  const label = String(body.label || '').trim();
  const title = String(body.title || '').trim();
  if (!Number.isInteger(no) || no < -2 || no > 8) return { error: '楼层编号需为 -2 至 8 的整数' };
  if (!name) return { error: '楼层名称不能为空' };
  return { no, name, label: label || (no < 0 ? `B${Math.abs(no)}` : `${no}F`), title };
}

router.post('/floors', requireRole('admin'), (req, res) => {
  const p = floorPayload(req.body || {});
  if (p.error) return res.status(400).json({ ok: false, error: p.error });
  const count = db.prepare('SELECT COUNT(*) AS c FROM floors').get().c;
  if (count >= 5) return res.status(400).json({ ok: false, error: '最多支持 5 个楼层' });
  if (db.prepare('SELECT 1 FROM floors WHERE floor_no = ?').get(p.no)) {
    return res.status(400).json({ ok: false, error: '该楼层已存在' });
  }
  const data = { no: p.no, name: p.name, label: p.label, title: p.title };
  db.prepare(`INSERT INTO floors (floor_no,name,label,title,plan_image,data,updated_at)
              VALUES (?,?,?,?,NULL,?,?)`).run(p.no, p.name, p.label, p.title, JSON.stringify(data), Date.now());
  rebuildCache();
  audit(req.user, '新增楼层', p.name, String(p.no), req.ip);
  res.status(201).json({ ok: true, data });
});

router.put('/floors/:no', requireRole('admin'), (req, res) => {
  const no = Number(req.params.no);
  const row = db.prepare('SELECT * FROM floors WHERE floor_no = ?').get(no);
  if (!row) return res.status(404).json({ ok: false, error: '楼层不存在' });
  const body = req.body || {};
  const name = String(body.name || row.name || '').trim();
  const label = String(body.label || row.label || '').trim();
  const title = String(body.title != null ? body.title : row.title || '').trim();
  if (!name) return res.status(400).json({ ok: false, error: '楼层名称不能为空' });
  const data = Object.assign({}, JSON.parse(row.data || '{}'), { no, name, label, title });
  db.prepare('UPDATE floors SET name=?, label=?, title=?, data=?, updated_at=? WHERE floor_no=?')
    .run(name, label, title, JSON.stringify(data), Date.now(), no);
  rebuildCache();
  audit(req.user, '修改楼层', name, String(no), req.ip);
  res.json({ ok: true, data });
});

router.delete('/floors/:no', requireRole('admin'), (req, res) => {
  const no = Number(req.params.no);
  const row = db.prepare('SELECT * FROM floors WHERE floor_no = ?').get(no);
  if (!row) return res.status(404).json({ ok: false, error: '楼层不存在' });
  const count = db.prepare('SELECT COUNT(*) AS c FROM floors').get().c;
  if (count <= 3) return res.status(400).json({ ok: false, error: '至少保留 3 个楼层' });
  const used = db.prepare(`SELECT
      (SELECT COUNT(*) FROM merchants WHERE floor_no=?) AS m,
      (SELECT COUNT(*) FROM nodes WHERE floor_no=?) AS n,
      (SELECT COUNT(*) FROM facilities WHERE floor_no=?) AS f`).get(no, no, no);
  if (used.m || used.n || used.f) {
    return res.status(400).json({ ok: false, error: `该层仍有 ${used.m} 家商户 / ${used.n} 个节点 / ${used.f} 处设施，不能删除` });
  }
  db.prepare('DELETE FROM floors WHERE floor_no = ?').run(no);
  rebuildCache();
  audit(req.user, '删除楼层', row.name, String(no), req.ip);
  res.json({ ok: true });
});

/* ---------------------------------------------------- 拓扑节点与邻接关系 */
const NODE_TYPES = new Set(['cross', 'elevator', 'escalator', 'service', 'entrance', 'wc', 'amenity']);

function nodeLinks(v) {
  if (v == null) return [];
  if (!Array.isArray(v)) return null;
  return Array.from(new Set(v.map((x) => String(x).trim()).filter(Boolean)));
}

function applyLinks(code, nextLinks, oldLinks) {
  const old = new Set(oldLinks || []);
  const next = new Set(nextLinks || []);
  next.forEach((nb) => {
    if (nb === code) return;
    const row = db.prepare('SELECT links FROM nodes WHERE code = ?').get(nb);
    if (!row) return;
    const back = JSON.parse(row.links || '[]');
    if (back.indexOf(code) < 0) {
      back.push(code);
      db.prepare('UPDATE nodes SET links=?, updated_at=? WHERE code=?').run(JSON.stringify(back), Date.now(), nb);
    }
  });
  old.forEach((nb) => {
    if (next.has(nb)) return;
    const row = db.prepare('SELECT links FROM nodes WHERE code = ?').get(nb);
    if (!row) return;
    const back = JSON.parse(row.links || '[]').filter((x) => x !== code);
    db.prepare('UPDATE nodes SET links=?, updated_at=? WHERE code=?').run(JSON.stringify(back), Date.now(), nb);
  });
}

router.post('/nodes', requireRole('admin'), (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim();
  const type = String(b.type || 'cross');
  const floorNo = Number(b.floorNo);
  const x = Number(b.x); const z = Number(b.z);
  let links = nodeLinks(b.links);
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(code)) return res.status(400).json({ ok: false, error: '节点编码需为 2–40 位字母/数字/下划线' });
  if (!NODE_TYPES.has(type)) return res.status(400).json({ ok: false, error: '节点类型非法' });
  if (!cache.floors.some((f) => Number(f.no) === floorNo)) return res.status(400).json({ ok: false, error: '楼层不存在' });
  if (!Number.isFinite(x) || !Number.isFinite(z)) return res.status(400).json({ ok: false, error: '坐标需为数字' });
  if (links === null) return res.status(400).json({ ok: false, error: '邻接节点需为数组' });
  links = links.filter((c) => c !== code);
  if (db.prepare('SELECT 1 FROM nodes WHERE code = ?').get(code)) return res.status(400).json({ ok: false, error: '节点编码已存在' });
  const bad = links.find((c) => !db.prepare('SELECT 1 FROM nodes WHERE code = ?').get(c));
  if (bad) return res.status(400).json({ ok: false, error: `邻接节点不存在：${bad}` });

  const data = { code, type, floorNo, x, z, link: links };
  const tx = db.transaction(() => {
    db.prepare(`INSERT INTO nodes (code,type,floor_no,x,z,links,data,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(code, type, floorNo, x, z, JSON.stringify(links), JSON.stringify(data), Date.now());
    applyLinks(code, links, []);
  });
  tx();
  rebuildCache();
  audit(req.user, '新增节点', code, `${type} ${x},${z}`, req.ip);
  res.status(201).json({ ok: true, data });
});

router.put('/nodes/:code', requireRole('admin'), (req, res) => {
  const code = String(req.params.code);
  const row = db.prepare('SELECT * FROM nodes WHERE code = ?').get(code);
  if (!row) return res.status(404).json({ ok: false, error: '节点不存在' });
  if (code.indexOf('shop_') === 0) return res.status(400).json({ ok: false, error: '店铺节点请通过商户编辑维护' });
  const b = req.body || {};
  const type = String(b.type || row.type);
  const floorNo = b.floorNo != null ? Number(b.floorNo) : row.floor_no;
  const x = b.x != null ? Number(b.x) : row.x;
  const z = b.z != null ? Number(b.z) : row.z;
  let links = b.links != null ? nodeLinks(b.links) : JSON.parse(row.links || '[]');
  if (!NODE_TYPES.has(type)) return res.status(400).json({ ok: false, error: '节点类型非法' });
  if (!cache.floors.some((f) => Number(f.no) === floorNo)) return res.status(400).json({ ok: false, error: '楼层不存在' });
  if (!Number.isFinite(x) || !Number.isFinite(z)) return res.status(400).json({ ok: false, error: '坐标需为数字' });
  if (links === null) return res.status(400).json({ ok: false, error: '邻接节点需为数组' });
  links = links.filter((c) => c !== code);
  const bad = links.find((c) => !db.prepare('SELECT 1 FROM nodes WHERE code = ?').get(c));
  if (bad) return res.status(400).json({ ok: false, error: `邻接节点不存在：${bad}` });

  const oldLinks = JSON.parse(row.links || '[]');
  const data = Object.assign({}, JSON.parse(row.data || '{}'), { code, type, floorNo, x, z, link: links });
  const tx = db.transaction(() => {
    db.prepare('UPDATE nodes SET type=?, floor_no=?, x=?, z=?, links=?, data=?, updated_at=? WHERE code=?')
      .run(type, floorNo, x, z, JSON.stringify(links), JSON.stringify(data), Date.now(), code);
    applyLinks(code, links, oldLinks);
  });
  tx();
  rebuildCache();
  audit(req.user, '修改节点', code, `${type} ${x},${z} / ${links.length} 条邻接`, req.ip);
  res.json({ ok: true, data });
});

router.delete('/nodes/:code', requireRole('admin'), (req, res) => {
  const code = String(req.params.code);
  const row = db.prepare('SELECT * FROM nodes WHERE code = ?').get(code);
  if (!row) return res.status(404).json({ ok: false, error: '节点不存在' });
  if (code.indexOf('shop_') === 0) return res.status(400).json({ ok: false, error: '店铺节点请通过删除商户维护' });
  const used = db.prepare('SELECT COUNT(*) AS c FROM facilities WHERE node_code = ?').get(code).c;
  if (used) return res.status(400).json({ ok: false, error: `该节点被 ${used} 处公共设施引用，请先调整设施` });
  const tx = db.transaction(() => {
    applyLinks(code, [], JSON.parse(row.links || '[]'));
    db.prepare('DELETE FROM nodes WHERE code = ?').run(code);
  });
  tx();
  rebuildCache();
  audit(req.user, '删除节点', code, '', req.ip);
  res.json({ ok: true });
});

module.exports = router;
module.exports.createProduct=createProduct;
module.exports.updateProduct=updateProduct;
