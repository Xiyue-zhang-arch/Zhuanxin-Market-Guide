'use strict';
/* 仿真配置：数据源、演示时钟、参数、人工录入、发布（含发布前校验） */
const express = require('express');
const { db, cache, readConfig, writeConfig, rebuildCache } = require('../db');
const { requireAuth, requireRole, audit } = require('../auth');
const sim = require('../sim');
const { validatePublish } = require('./admin');

const router = express.Router();

router.post('/source', requireRole('admin'), (req, res) => {
  const src = (req.body || {}).dataSource;
  if (['simulation', 'device', 'manual'].indexOf(src) < 0) {
    return res.status(400).json({ ok: false, error: '数据来源取值非法' });
  }
  sim.saveParams({ dataSource: src });
  writeConfig('config', Object.assign(readConfig('config', {}), { dataSource: src }));
  audit(req.user, '切换数据源', src, '', req.ip);
  try {
    const list = sim.tick();
    if (global.__broadcast) global.__broadcast({ type: 'realtime.update', timestamp: Date.now(), data: { list, clockMinutes: sim.params().clockMinutes, dataSource: src, history: sim.history(60) } });
  } catch (e) { /* ignore */ }
  res.json({ ok: true, dataSource: src });
});

router.post('/clock', requireRole('admin', 'operator'), (req, res) => {
  const min = Number((req.body || {}).minutes);
  if (!Number.isFinite(min) || min < 0 || min > 1439) {
    return res.status(400).json({ ok: false, error: '时钟取值需在 0-1439 分钟之间' });
  }
  sim.saveParams({ clockMinutes: Math.round(min) });
  writeConfig('config', Object.assign(readConfig('config', {}), { clockMinutes: Math.round(min) }));
  res.json({ ok: true, clockMinutes: Math.round(min) });
});

router.post('/params', requireRole('admin'), (req, res) => {
  const body = req.body || {};
  const allowed = ['enabled', 'intervalSec', 'timeScale', 'lambdaNormal', 'lambdaLunch',
    'lambdaDinner', 'heatScale', 'share', 'renege', 'clockAuto'];
  const patch = {};
  Object.keys(body).forEach((k) => { if (allowed.indexOf(k) >= 0) patch[k] = body[k]; });
  const next = sim.saveParams(patch);
  if (patch.intervalSec) sim.start(global.__broadcast || null);
  res.json({ ok: true, params: next });
});

router.post('/manual', requireRole('admin', 'operator'), (req, res) => {
  const b = req.body || {};
  const id = Number(b.merchantId);
  if (!cache.merchantById.has(id)) return res.status(404).json({ ok: false, error: '商户不存在' });
  const cur = Math.max(0, Math.round(Number(b.current) || 0));
  const queue = Math.max(0, Math.round(Number(b.queue) || 0));
  const mer = cache.merchantById.get(id);
  const cap = Number(mer.capacity) || 20;
  const lam = sim.lambdaFor(mer) || Number(mer.serviceRate) || cap;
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
      (cur + queue) / Math.max(1, cap) >= 0.95 ? 1 : 0, queue + cur >= cap ? 1 : 0, 'manual', now);
  db.prepare(`UPDATE merchants SET current_count=?, queue_count=?, wait_minutes=?, full=?, data_source=?, updated_at=? WHERE id=?`)
    .run(cur, queue, wait, queue + cur >= cap ? 1 : 0, 'manual', now, id);

  rebuildCache();
  audit(req.user, '人工录入', cache.merchantById.get(id).name, `${cur} 人 / 排队 ${queue}`, req.ip);
  res.json({ ok: true });
});

/* 发布：校验营业时间、容量上限与店铺区域中心点，通过后保存并即时生效 */
router.post('/publish', requireRole('admin'), (req, res) => {
  const params = (req.body || {}).params || {};
  const errors = validatePublish(params);
  if (errors.length) return res.status(400).json({ ok: false, error: errors.join('；'), errors });

  const allowed = ['enabled', 'intervalSec', 'timeScale', 'lambdaNormal', 'lambdaLunch',
    'lambdaDinner', 'heatScale', 'share', 'renege', 'dataSource', 'clockAuto'];
  const patch = {};
  Object.keys(params).forEach((k) => { if (allowed.indexOf(k) >= 0) patch[k] = params[k]; });
  const next = sim.saveParams(patch);
  if (patch.intervalSec) sim.start(global.__broadcast || null);
  audit(req.user, '发布配置', 'simParams', JSON.stringify(patch).slice(0, 200), req.ip);
  res.json({ ok: true, params: next, publishedAt: Date.now() });
});

/* 手工推进一个仿真步：用于自检与演示，避免等待 30 秒 */
router.post('/tick', requireRole('admin'), (req, res) => {
  const list = sim.tick();
  if (global.__broadcast) {
    global.__broadcast({
      type: 'realtime.update', timestamp: Date.now(),
      data: { list, clockMinutes: sim.params().clockMinutes, dataSource: sim.params().dataSource, history: sim.history(60) },
    });
  }
  res.json({ ok: true, count: list.length });
});

module.exports = router;
