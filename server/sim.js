'use strict';
/* 仿真引擎：泊松到达 + M/M/c（Erlang-C）稳态解，事务批量 UPSERT，每 10 步落一次采样 */
const { db, cache, readConfig, writeConfig, bumpVersion } = require('./db');

let step = 0;
let timer = null;
let broadcaster = null;

function params() {
  return Object.assign({}, readConfig('sim', cache.sim) || {});
}

function saveParams(patch) {
  const next = Object.assign(params(), patch || {});
  writeConfig('sim', next);
  cache.sim = next;
  return next;
}

function poisson(lambda) {
  if (lambda <= 0) return 0;
  if (lambda > 30) {
    const u1 = Math.random() || 1e-9;
    const u2 = Math.random();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.max(0, Math.round(lambda + z * Math.sqrt(lambda)));
  }
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do { k += 1; p *= Math.random(); } while (p > L);
  return k - 1;
}

/* Erlang-C：给定到达率 λ、服务率 μ（人/小时）、服务台数 c，返回排队人数与等待时长 */
function erlangC(lambda, mu, c) {
  if (lambda <= 0 || mu <= 0 || c < 1) return { lq: 0, wq: 0, rho: 0, saturated: false };
  const a = lambda / mu;
  const rho = a / c;
  if (rho >= 1) {
    // 过饱和：排队按超出部分线性放大，避免除零
    const lq = Math.min(999, Math.round((rho - 1) * c * 6));
    return { lq, wq: lq / Math.max(1, lambda), rho: Math.min(2, rho), saturated: true };
  }
  let sum = 0;
  let term = 1;
  for (let k = 1; k <= c; k++) {
    term *= a / k;
    sum += term;
  }
  const p0 = 1 / (1 + sum + (term * rho) / (1 - rho));
  const pw = (term * rho * p0) / (1 - rho);          // 到达需等待的概率
  const lq = (pw * rho) / (1 - rho);                 // 平均排队人数
  return { lq, wq: lq / lambda, rho, saturated: rho >= 0.95 };
}

function lambdaOf(minute, p) {
  const m = ((minute % 1440) + 1440) % 1440;
  const hhmm = m;
  if (hhmm >= 11 * 60 + 30 && hhmm <= 13 * 60 + 30) return Number(p.lambdaLunch || 130);
  if (hhmm >= 17 * 60 + 30 && hhmm <= 20 * 60) return Number(p.lambdaDinner || 150);
  return Number(p.lambdaNormal || 40);
}

const UPSERT = db.prepare(`INSERT INTO realtime_status
  (merchant_id, current_count, queue_count, capacity, wait_minutes, rho, saturated, full, data_source, last_update_time)
  VALUES (@merchant_id, @current_count, @queue_count, @capacity, @wait_minutes, @rho, @saturated, @full, @data_source, @last_update_time)
  ON CONFLICT(merchant_id) DO UPDATE SET
    current_count = excluded.current_count,
    queue_count = excluded.queue_count,
    capacity = excluded.capacity,
    wait_minutes = excluded.wait_minutes,
    rho = excluded.rho,
    saturated = excluded.saturated,
    full = excluded.full,
    data_source = excluded.data_source,
    last_update_time = excluded.last_update_time`);

const UPDATE_MERCHANT = db.prepare(`UPDATE merchants SET
  current_count = @current_count, queue_count = @queue_count, wait_minutes = @wait_minutes,
  full = @full, data_source = @data_source, updated_at = @last_update_time
  WHERE id = @merchant_id`);

const INSERT_SAMPLE = db.prepare(`INSERT INTO flow_samples
  (merchant_id, ts, current_count, queue_count, data_source) VALUES (?,?,?,?,?)`);

const saveTx = db.transaction((items) => {
  items.forEach((it) => {
    UPSERT.run(it);
    UPDATE_MERCHANT.run(it);
  });
});

const sampleTx = db.transaction((items, ts) => {
  items.forEach((it) => INSERT_SAMPLE.run(it.merchant_id, ts, it.current_count, it.queue_count, it.data_source));
});

/* 推进一个仿真步：泊松到达 + M/M/c（Erlang-C）稳态排队 + Little 公式
 * dt 取推送周期（30 秒），到达率 λ 与整店服务率 serviceRate 按小时计；
 * 服务台数 c 取商户 channels，单台服务率 μ0 = serviceRate / c。
 * 数据源不是 simulation 时不生成任何数值，保留人工录入/设备上报的原始值。 */
const READ_RT = db.prepare(`SELECT merchant_id,current_count,queue_count,capacity,wait_minutes,
                                   rho,saturated,full,data_source,last_update_time
                            FROM realtime_status`);

function tick() {
  const p = params();
  const source = p.dataSource || 'simulation';
  const now = Date.now();

  if (source !== 'simulation') {
    step += 1;
    return READ_RT.all().map(rowToWs);
  }

  const minute = Number(p.clockMinutes != null ? p.clockMinutes : 600);
  const lambdaBase = lambdaOf(minute, p) * Number(p.heatScale || 1);
  const dtHours = Math.max(5, Number(p.intervalSec) || 30) / 3600;   // 30s = 1/120 h
  const prev = new Map(READ_RT.all().map((r) => [r.merchant_id, r]));
  const items = [];

  cache.merchants.forEach((m) => {
    const cap = Math.max(4, Number(m.capacity) || 20);
    const c = Math.max(1, Math.round(Number(m.channels) || Math.ceil(cap / 50) || 1));
    const mu0 = Math.max(1, (Number(m.serviceRate) || cap * 1.1) / c);  // 单台服务率（人/小时）
    const heat = Number(m.heat) || 1;
    const lam = Math.max(0, lambdaBase * heat);                        // 单店到达率（人/小时）
    const dwell = (m.category === '餐饮' || m.category === '娱乐') ? 0.5 : 0.33;

    const old = prev.get(m.id) || {};
    let inside0 = Number(old.current_count) || 0;
    // 首次 / 从手工或设备切回仿真 / 空场时，用稳态值起步，避免从 0 缓慢爬升
    if (!old.last_update_time || old.data_source !== 'simulation' || inside0 === 0) {
      inside0 = Math.min(cap, Math.max(0, Math.round(lam * dwell)));
    }

    const arrivals = poisson(lam * dtHours);                          // 泊松到达
    const departures = poisson((inside0 / Math.max(0.05, dwell)) * dtHours);
    const inside = Math.max(0, Math.min(cap, inside0 + arrivals - departures));

    const { lq, rho, saturated } = erlangC(lam, mu0, c);               // M/M/c 稳态
    const jitter = 0.85 + Math.random() * 0.3;                         // ±15% 扰动
    const queue = Math.min(Math.round(cap * 0.9), Math.max(0, Math.round(lq * jitter)));
    const wait = queue > 0 ? Math.max(1, Math.round((queue / Math.max(1, lam)) * 60)) : 0; // Wq = Lq/λ

    items.push({
      merchant_id: m.id,
      current_count: inside,
      queue_count: queue,
      capacity: cap,
      wait_minutes: wait,
      rho: Number.isFinite(rho) ? Math.min(1.5, rho) : 0,
      saturated: saturated ? 1 : 0,
      full: inside >= cap ? 1 : 0,
      data_source: source,
      last_update_time: now,
    });
  });

  saveTx(items);
  bumpVersion();
  /* 同步内存缓存，保证 /bootstrap 里的商户列表与 realtime 快照同源 */
  items.forEach((it) => {
    const m = cache.merchantById.get(it.merchant_id);
    if (!m) return;
    m.currentCount = it.current_count;
    m.queueCount = it.queue_count;
    m.waitMinutes = it.wait_minutes;
    m.full = !!it.full;
    m.updatedAt = it.last_update_time;
  });
  step += 1;
  if (step % 10 === 1) sampleTx(items, now);

  return items.map(rowToWs);
}

function rowToWs(it) {
  return {
    merchantId: it.merchant_id,
    currentCount: it.current_count,
    queueCount: it.queue_count,
    waitMinutes: it.wait_minutes,
    capacity: it.capacity,
    rho: it.rho,
    saturated: !!it.saturated,
    full: !!it.full,
    dataSource: it.data_source,
    lastUpdate: it.last_update_time,
  };
}

function advanceClock() {
  const p = params();
  if (p.clockAuto === false) return p.clockMinutes;
  const next = ((Number(p.clockMinutes || 0) + Math.max(1, Number(p.timeScale) || 30)) % 1440 + 1440) % 1440;
  saveParams({ clockMinutes: next });
  writeConfig('config', Object.assign(readConfig('config', {}), { clockMinutes: next }));
  return next;
}

/* 当前时段某商户的到达率（人/小时），供人工录入/设备上报换算等位时长 */
function lambdaFor(m) {
  const p = params();
  const base = lambdaOf(Number(p.clockMinutes != null ? p.clockMinutes : 600), p) * Number(p.heatScale || 1);
  return Math.max(0, base * Number(m && m.heat ? m.heat : 1));
}

function snapshot() {
  return {
    list: db.prepare('SELECT * FROM realtime_status').all().map(rowToWs),
    clockMinutes: params().clockMinutes,
    dataSource: params().dataSource || 'simulation',
  };
}

function history(n) {
  const rows = db.prepare('SELECT ts, current_count, queue_count FROM flow_samples ORDER BY ts DESC LIMIT 600').all();
  const buckets = new Map();
  rows.forEach((r) => {
    const d = new Date(r.ts);
    const key = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const b = buckets.get(key) || { label: key, total: 0, queue: 0, floors: {}, full: 0, ts: r.ts };
    b.total += r.current_count;
    b.queue += r.queue_count;
    buckets.set(key, b);
  });
  return Array.from(buckets.values()).sort((a, b) => a.ts - b.ts).slice(-n);
}

function start(broadcast) {
  broadcaster = broadcast;
  stop();
  const interval = Math.max(5, Number(params().intervalSec) || 30) * 1000;
  timer = setInterval(() => {
    try {
      advanceClock();
      const list = tick();
      if (broadcaster) {
        broadcaster({
          type: 'realtime.update',
          timestamp: Date.now(),
          data: { list, clockMinutes: params().clockMinutes, dataSource: params().dataSource, history: history(60) },
        });
      }
    } catch (e) {
      console.error('[sim] tick failed', e);
    }
  }, interval);
  if (timer.unref) timer.unref();
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { tick, snapshot, start, stop, params, saveParams, advanceClock, history, erlangC, poisson, lambdaFor };
