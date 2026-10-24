'use strict';
/* 定位上报与路径记录：写入后由服务端复算距离并返回一致性标记 */
const express = require('express');
const { db, cache, rebuildCache } = require('../db');
const sim = require('../sim');
const { requireAuth, requireRole, audit } = require('../auth');
const { measure } = require('./route');

const router = express.Router();

router.post('/positions', requireAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(`INSERT INTO positions (user_key,user_id,floor_no,x,z,locate_type,accuracy,created_at)
              VALUES (?,?,?,?,?,?,?,?)`).run(
    b.userId || `web-${req.user.username}`, req.user.id,
    b.floorNo != null ? b.floorNo : null, b.x != null ? b.x : null, b.z != null ? b.z : null,
    b.locateType || 'manual', b.accuracy || '', Date.now()
  );
  res.json({ ok: true });
});

router.post('/path-history', requireAuth, (req, res) => {
  const b = req.body || {};
  const serverDistance = measure(b.points || []);
  const clientDistance = Number(b.distance) || 0;
  const delta = Math.round(Math.abs(serverDistance - clientDistance) * 100) / 100;
  const verify = {
    consistent: delta <= 1,
    clientDistance,
    serverDistance,
    delta,
  };

  const info = db.prepare(`INSERT INTO path_history
    (user_key,user_id,start_node,end_node,points,distance,duration_ms,floors,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    b.userId || `web-${req.user.username}`, req.user.id, b.startNode || null, b.endNode || null,
    JSON.stringify(b.points || []), serverDistance, Math.round(Number(b.durationMs) || 0),
    JSON.stringify(b.floors || []), Date.now()
  );

  if (delta > 1) {
    console.warn(`[route] 前后端路径距离不一致：客户端 ${clientDistance} 米，服务端 ${serverDistance} 米`);
  }
  audit(req.user, '路径记录', `${b.startNode || ''} → ${b.endNode || ''}`, `${serverDistance} 米`, req.ip);

  res.json({ ok: true, data: { id: info.lastInsertRowid, distance: serverDistance }, verify });
});

/* 设备采集上报：真实部署时由 WiFi 探针 / 摄像头网关调用；写入后标记 data_source=device
 * 仅管理员与运营可写；全局数据源需切到 device，仿真引擎才不会覆盖 */
router.post('/device', requireRole('admin', 'operator'), (req, res) => {
  const b = req.body || {};
  const id = Number(b.merchantId);
  const m = cache.merchantById.get(id);
  if (!m) return res.status(404).json({ ok: false, error: '商户不存在' });
  const cur = Math.max(0, Math.round(Number(b.current) || 0));
  const queue = Math.max(0, Math.round(Number(b.queue) || 0));
  const cap = Number(m.capacity) || 20;
  const lam = sim.lambdaFor(m) || Number(m.serviceRate) || cap;
  const wait = queue > 0 ? Math.max(1, Math.round(queue / Math.max(1, lam) * 60)) : 0;
  const now = Date.now();
  db.prepare(`INSERT INTO realtime_status
    (merchant_id,current_count,queue_count,capacity,wait_minutes,rho,saturated,full,data_source,last_update_time)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(merchant_id) DO UPDATE SET
      current_count=excluded.current_count, queue_count=excluded.queue_count,
      wait_minutes=excluded.wait_minutes, rho=excluded.rho, saturated=excluded.saturated,
      full=excluded.full, data_source=excluded.data_source, last_update_time=excluded.last_update_time`)
    .run(id, cur, queue, cap, wait, Math.min(1.5, (cur + queue) / Math.max(1, cap)),
      (cur + queue) / Math.max(1, cap) >= 0.95 ? 1 : 0, cur >= cap ? 1 : 0, 'device', now);
  db.prepare(`UPDATE merchants SET current_count=?, queue_count=?, wait_minutes=?, full=?, data_source=?, updated_at=? WHERE id=?`)
    .run(cur, queue, wait, cur >= cap ? 1 : 0, 'device', now, id);
  rebuildCache();
  audit(req.user, '设备上报', m.name, `${cur} 人 / 排队 ${queue}`, req.ip);
  res.json({ ok: true, dataSource: 'device', merchantId: id, current: cur, queue, wait });
});

module.exports = router;
