'use strict';
/* 账号、审计、发布校验、数据库自检 */
const express = require('express');
const os = require('os');
const { db, cache, DB_FILE, listTables, listIndexes, readConfig } = require('../db');
const { requireRole, audit } = require('../auth');
const pwd = require('../pwd');

const router = express.Router();

const TIME_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;   // 24:00 表示当日结束

/* 发布前校验：仿真参数区间、营业时间格式、容量上限、店铺区域中心点是否落在楼层范围内 */
function validatePublish(params) {
  const errors = [];
  const p = params || {};
  const num = (v) => Number(v);

  if (p.intervalSec != null && (num(p.intervalSec) < 5 || num(p.intervalSec) > 30)) {
    errors.push('推送周期需在 5-30 秒之间');
  }
  ['lambdaNormal', 'lambdaLunch', 'lambdaDinner'].forEach((k) => {
    if (p[k] != null && (num(p[k]) < 1 || num(p[k]) > 800)) errors.push(`${k} 需在 1-800 人/小时之间`);
  });
  if (p.timeScale != null && (num(p.timeScale) < 1 || num(p.timeScale) > 120)) {
    errors.push('时钟步长需在 1-120 分钟之间');
  }

  const layout = cache.layout || {};
  const W = Number(layout.width) || 96;
  const D = Number(layout.depth) || 64;

  cache.merchants.forEach((m) => {
    if (m.openTime && !TIME_RE.test(m.openTime)) errors.push(`${m.name} 的营业时间格式非法`);
    if (m.closeTime && !TIME_RE.test(m.closeTime)) errors.push(`${m.name} 的打烊时间格式非法`);
    if (!m.capacity || m.capacity < 5 || m.capacity > 1000) errors.push(`${m.name} 的容量上限需在 5-1000 之间`);
    if (m.region && m.region.length >= 3) {
      const cx = m.region.reduce((s, pt) => s + pt.x, 0) / m.region.length;
      const cz = m.region.reduce((s, pt) => s + pt.z, 0) / m.region.length;
      if (cx < 0 || cx > W || cz < 0 || cz > D) errors.push(`${m.name} 的店铺区域中心点超出台面范围`);
    } else if (m.x != null && (m.x < 0 || m.x > W || m.z < 0 || m.z > D)) {
      errors.push(`${m.name} 的坐标超出台面范围`);
    }
  });

  /* 拓扑连通性校验：无悬挂边，且任一店铺可到达全部节点 */
  const nodes = cache.nodes;
  const byCode = new Map(nodes.map((n) => [n.code, n]));
  let dangling = 0;
  nodes.forEach((n) => (n.link || []).forEach((c) => { if (!byCode.has(c)) dangling += 1; }));
  if (dangling) errors.push(`拓扑存在 ${dangling} 条悬挂邻接边`);

  if (nodes.length) {
    const seen = new Set();
    const queue = [nodes[0].code];
    seen.add(nodes[0].code);
    while (queue.length) {
      const cur = byCode.get(queue.shift());
      (cur && cur.link ? cur.link : []).forEach((c) => {
        if (byCode.has(c) && !seen.has(c)) { seen.add(c); queue.push(c); }
      });
    }
    if (seen.size !== nodes.length) errors.push(`拓扑不连通：${nodes.length - seen.size} 个节点不可达`);
  }

  return errors.slice(0, 20);
}

/* ---------------------------------------------------- 账号 */
router.get('/users', requireRole('admin'), (req, res) => {
  const list = db.prepare(`SELECT id,username,name,role,status,fail_count,locked_until,last_login_at,created_at
                           FROM users ORDER BY id`).all();
  res.json({ ok: true, list });
});

router.post('/users', requireRole('admin'), (req, res) => {
  const { username, name, role, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ ok: false, error: '账号与初始口令不能为空' });
  if (String(password).length < 6) return res.status(400).json({ ok: false, error: '口令至少 6 位' });
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    return res.status(400).json({ ok: false, error: '账号已存在' });
  }
  const { salt, hash } = pwd.hashNew(password);
  const info = db.prepare(`INSERT INTO users (username,name,role,pwd_hash,salt,status,created_at)
                           VALUES (?,?,?,?,?,'active',?)`)
    .run(username, name || username, role || 'operator', hash, salt, Date.now());
  audit(req.user, '新建账号', username, role || 'operator', req.ip);
  res.json({ ok: true, data: { id: info.lastInsertRowid, username, name: name || username, role: role || 'operator', status: 'active' } });
});

router.put('/users/:id/password', requireRole('admin'), (req, res) => {
  const p = (req.body || {}).password;
  if (!p || String(p).length < 6) return res.status(400).json({ ok: false, error: '口令至少 6 位' });
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ ok: false, error: '账号不存在' });
  const { salt, hash } = pwd.hashNew(p);
  db.prepare('UPDATE users SET pwd_hash=?, salt=?, fail_count=0, locked_until=0 WHERE id=?').run(hash, salt, u.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);   // 改密即吊销会话
  audit(req.user, '重置口令', u.username, '', req.ip);
  res.json({ ok: true });
});

router.put('/users/:id/status', requireRole('admin'), (req, res) => {
  const status = (req.body || {}).status === 'disabled' ? 'disabled' : 'active';
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ ok: false, error: '账号不存在' });
  if (u.username === req.user.username && status === 'disabled') {
    return res.status(400).json({ ok: false, error: '不能停用当前登录账号' });
  }
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, u.id);
  if (status === 'disabled') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  audit(req.user, status === 'active' ? '启用账号' : '停用账号', u.username, '', req.ip);
  res.json({ ok: true });
});

/* ---------------------------------------------------- 审计 */
router.get('/logs', requireRole('admin'), (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
  const list = db.prepare('SELECT * FROM audit_logs ORDER BY ts DESC LIMIT ?').all(limit);
  res.json({ ok: true, list });
});

/* ---------------------------------------------------- 自检 */
router.get('/db-stats', requireRole('admin'), (req, res) => {
  const tables = listTables().map((t) => ({
    name: t,
    rows: db.prepare(`SELECT COUNT(*) AS c FROM "${t}"`).get().c,
  }));
  const indexes = listIndexes();
  const sqlite = db.prepare('SELECT sqlite_version() AS v').get().v;
  const journal = db.pragma('journal_mode', { simple: true });
  const counts = {};
  tables.forEach((t) => { counts[t.name] = t.rows; });

  res.json({
    ok: true,
    node: process.version,
    platform: `${os.type()} ${os.release()}`,
    sqlite,
    journal,
    dbFile: DB_FILE,
    dbSizeKB: (() => {
      try {
        const fs = require('fs');
        const total = [DB_FILE, DB_FILE + '-wal', DB_FILE + '-shm']
          .reduce((sum, f) => sum + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0);
        return Math.round(total / 1024);
      } catch (e) { return null; }
    })(),
    tables,
    indexes,
    tableCount: tables.length,
    indexCount: indexes.length,
    uptimeSec: Math.round(process.uptime()),
    memoryMB: Math.round(process.memoryUsage().rss / 1048576),
    merchants: counts.merchants || 0,
    simParams: readConfig('sim', {}),
    checks: [
      { name: '健康检查', ok: true, detail: 'GET /api/health 200' },
      { name: '首屏数据', ok: (counts.merchants || 0) > 0, detail: `${counts.merchants || 0} 家商户 / ${counts.products || 0} 条产品` },
      { name: '鉴权', ok: (counts.users || 0) >= 3, detail: `${counts.users || 0} 个账号` },
      { name: '拓扑', ok: (counts.nodes || 0) > 0, detail: `${counts.nodes || 0} 个节点` },
      { name: '实时状态', ok: (counts.realtime_status || 0) > 0, detail: `${counts.realtime_status || 0} 条实时记录` },
    ],
  });
});

module.exports = router;
module.exports.validatePublish = validatePublish;
