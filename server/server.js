'use strict';
/* 应用入口：单端口承载静态资源、REST 接口与 WebSocket
 * 职责：安全头、请求体限制、写接口限流、路由挂载、仿真调度、连接心跳、数据清理 */
const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const app = express();
const ROOT = path.join(__dirname, '..');

const auth = require('./auth');
const sim = require('./sim');
const { sessionOf } = require('./auth');
const { db } = require('./db');

const PORT = Number(process.env.PORT || 3000);

/* ------------------------------------------------------------------ 中间件 */
app.disable('x-powered-by');
// 仅当显式声明位于可信代理后才解析 X-Forwarded-For，防止伪造来源绕过限流
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: false, limit: '6mb' }));
app.use(auth.writeLimiter);

/* ------------------------------------------------------------------ 路由 */
app.get('/api/health', (req, res) => res.json({ ok: true, ts: Date.now(), uptime: Math.round(process.uptime()) }));
if(process.env.ZX_DEMO){
 require('./routes/market')(app);
 const html=require('./market-page')();
  const guide = require('./night-guide')(html);
  app.get('/guide', (req, res) => res.type('html').send(guide));
  app.get(['/', '/index.html'], (req, res) => res.type('html').send(html));
 app.use('/zx',express.static(path.join(ROOT,'zx')));
}
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/simulation', require('./routes/simulation'));
app.use('/api/assistant', require('./routes/assistant'));
app.use('/api', require('./routes/data'));
app.use('/api', require('./routes/route'));
app.use('/api', require('./routes/telemetry'));

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: '接口不存在' }));

/* ------------------------------------------------------------------ 静态资源（白名单，避免 /data、/server 被直接下载） */
app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/status.html', (req, res) => res.sendFile(path.join(ROOT, 'status.html')));

/* 源码包下载：只暴露 exports 目录下的压缩包，其余一律不可达 */
const DOWNLOAD_DIR = path.join(ROOT, 'exports');
app.get('/download/gt-mall-source.zip', (req, res) => {
  const file = path.join(DOWNLOAD_DIR, 'gt-mall-source.zip');
  if (!require('fs').existsSync(file)) {
    return res.status(404).json({ ok: false, error: '源码包尚未生成' });
  }
  res.download(file, 'gt-mall-source.zip');
});

/* ------------------------------------------------------------------ WebSocket */
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const clients = new Set();

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token') || '';
  if (!sessionOf(token)) {
    ws.close(4401, 'unauthorized');
    return;
  }
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  clients.add(ws);

  ws.send(JSON.stringify({
    type: 'connect', timestamp: Date.now(),
    data: { intervalSec: Math.max(5, Number(sim.params().intervalSec) || 30), online: true },
  }));
  // 建连即补发快照，避免首屏空窗
  ws.send(JSON.stringify({
    type: 'realtime.update', timestamp: Date.now(),
    data: Object.assign(sim.snapshot(), { history: sim.history(60) }),
  }));

  ws.on('message', (raw) => {
    let msg = null;
    try { msg = JSON.parse(String(raw)); } catch (e) { return; }
    if (msg.type === 'ping') {
      ws.isAlive = true;
      ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now(), data: { seq: msg.seq || 0 } }));
    }
  });
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});

function broadcast(payload) {
  const text = JSON.stringify(payload);
  clients.forEach((ws) => {
    if (ws.readyState === 1) ws.send(text);
  });
}
global.__broadcast = broadcast;

/* 协议层心跳：30 秒一次，连续两个周期无响应即断开 */
const heartbeat = setInterval(() => {
  clients.forEach((ws) => {
    if (ws.isAlive === false) { ws.terminate(); clients.delete(ws); return; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) { /* ignore */ }
  });
}, 30000);
heartbeat.unref();

/* ------------------------------------------------------------------ 调度 */
// 启动即推进一帧：避免首屏读到上一次运行的旧读数，与当前演示时钟保持一致
try { sim.tick(); } catch (e) { console.error('[sim] initial tick failed', e.message); }
sim.start(broadcast);

const cleanupTimer = setInterval(() => {
  try { auth.cleanup(); } catch (e) { console.error('[cleanup]', e.message); }
}, 60 * 60 * 1000);
cleanupTimer.unref();
auth.cleanup();

server.listen(PORT, process.env.ZX_DEMO ? '127.0.0.1' : '0.0.0.0', () => {
  const counts = db.prepare('SELECT (SELECT COUNT(*) FROM merchants) m, (SELECT COUNT(*) FROM products) p, (SELECT COUNT(*) FROM nodes) n').get();
  console.log(`[gt-mall] http://${process.env.ZX_DEMO ? '127.0.0.1' : '0.0.0.0'}:${PORT}  node=${process.version}  sqlite=${db.prepare('SELECT sqlite_version() v').get().v}`);
  console.log(`[gt-mall] 商户 ${counts.m} / 产品 ${counts.p} / 节点 ${counts.n}，仿真周期 ${Math.max(5, Number(sim.params().intervalSec) || 30)}s`);
});

function shutdown() {
  console.log('[gt-mall] 正在退出…');
  try { broadcast({ type: 'shutdown', timestamp: Date.now(), data: {} }); } catch (e) { /* ignore */ }
  sim.stop();
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
