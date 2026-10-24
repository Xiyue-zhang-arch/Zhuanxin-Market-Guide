'use strict';
/* 认证与会话：scrypt 校验、HMAC-SHA256 令牌、sessions 落库、角色中间件、写操作限流 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, DATA_DIR } = require('./db');
const pwd = require('./pwd');

const SESSION_MS = 30 * 60 * 1000;          // 普通会话 30 分钟
const REMEMBER_MS = 7 * 24 * 60 * 60 * 1000; // 记住登录 7 天
const MAX_FAIL = 5;
const LOCK_MS = 60 * 1000;

/* 密钥持久化，重启后已签发令牌仍可校验 */
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');
let SECRET;
try {
  SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
} catch (e) {
  SECRET = crypto.randomBytes(32).toString('hex');
}
if (!SECRET) SECRET = crypto.randomBytes(32).toString('hex');
try { fs.writeFileSync(SECRET_FILE, SECRET); } catch (e) { /* 只读环境忽略 */ }

const ROLE_TAB = { admin: 'admin', operator: 'dashboard', guest: 'guide' };
const ROLE_NAME = { admin: '系统管理员', operator: '运营人员', guest: '商场顾客' };
const ROLE_SHORT = { admin: '管', operator: '运', guest: '顾' };

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sign(payload) {
  const body = b64url(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('hex').slice(0, 32);
  return `${body}.${mac}`;
}

function verifyToken(token) {
  if (!token || token.indexOf('.') < 0) return null;
  const [body, mac] = token.split('.');
  const want = crypto.createHmac('sha256', SECRET).update(body).digest('hex').slice(0, 32);
  if (mac !== want) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64').toString('utf8'));
    if (!p.exp || p.exp < Date.now()) return null;
    return p;
  } catch (e) {
    return null;
  }
}

/* 令牌读取顺序：查询参数 → x-admin-token → Authorization */
function readToken(req) {
  const q = req.query && req.query.token;
  if (q) return String(q);
  const h1 = req.headers['x-admin-token'];
  if (h1) return String(h1).trim();
  const h2 = req.headers.authorization || '';
  if (h2.toLowerCase().startsWith('bearer ')) return h2.slice(7).trim();
  return '';
}

function userView(u) {
  return {
    id: u.id, username: u.username, name: u.name, role: u.role,
    tab: ROLE_TAB[u.role] || 'guide',
    roleName: ROLE_NAME[u.role] || u.role,
    short: ROLE_SHORT[u.role] || '客',
    loginAt: Date.now(),
  };
}

function audit(user, action, target, detail, ip) {
  db.prepare(`INSERT INTO audit_logs (user_id,user_key,role,action,target,detail,ip,ts)
              VALUES (?,?,?,?,?,?,?,?)`).run(
    user ? user.id : null, user ? user.username : 'anonymous', user ? user.role : '',
    action, target || '', detail || '', ip || '', Date.now()
  );
}

function login(username, password, remember, ip, ua) {
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || '').trim());
  if (!u) {
    audit(null, '登录失败', username, '账号不存在', ip);
    return { ok: false, code: 401, error: '账号或口令不正确' };
  }
  if (u.status !== 'active') {
    audit(u, '登录被拒', u.username, '账号已停用', ip);
    return { ok: false, code: 403, error: '该账号已被停用' };
  }
  if (u.locked_until && u.locked_until > Date.now()) {
    const left = Math.ceil((u.locked_until - Date.now()) / 1000);
    return { ok: false, code: 429, error: `口令错误次数过多，请 ${left} 秒后再试` };
  }
  if (!pwd.verify(password, u.salt, u.pwd_hash)) {
    const fail = u.fail_count + 1;
    const lock = fail >= MAX_FAIL ? Date.now() + LOCK_MS : 0;
    db.prepare('UPDATE users SET fail_count = ?, locked_until = ? WHERE id = ?')
      .run(lock ? 0 : fail, lock, u.id);
    audit(u, '登录失败', u.username, `第 ${fail} 次口令错误${lock ? '，已锁定 60 秒' : ''}`, ip);
    return {
      ok: false, code: 401,
      error: lock ? '口令错误次数过多，账号锁定 60 秒' : '账号或口令不正确',
    };
  }

  db.prepare('UPDATE users SET fail_count = 0, locked_until = 0, last_login_at = ? WHERE id = ?')
    .run(Date.now(), u.id);

  const ttl = remember ? REMEMBER_MS : SESSION_MS;
  const token = sign({ uid: u.id, u: u.username, r: u.role, iat: Date.now(), exp: Date.now() + ttl });
  db.prepare(`INSERT INTO sessions (token,user_id,role,ip,ua,issued_at,expires_at)
              VALUES (?,?,?,?,?,?,?)`).run(token, u.id, u.role, ip || '', ua || '', Date.now(), Date.now() + ttl);
  audit(u, '登录', u.username, remember ? '记住登录 7 天' : '普通会话 30 分钟', ip);
  return { ok: true, token, user: userView(u) };
}

function sessionOf(token) {
  const p = verifyToken(token);
  if (!p) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!row || row.expires_at < Date.now()) return null;
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!u || u.status !== 'active') return null;
  return u;
}

function logout(token, ip) {
  const p = verifyToken(token);
  if (p) {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(p.uid);
    audit(u, '退出登录', u ? u.username : '', '', ip);
  }
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

/* 中间件 */
function requireAuth(req, res, next) {
  const token = readToken(req);
  const u = sessionOf(token);
  if (!u) return res.status(401).json({ ok: false, error: '未登录或会话已过期' });
  req.user = u;
  req.token = token;
  next();
}

function requireRole(...roles) {
  return function (req, res, next) {
    if (!req.user) {
      const u = sessionOf(readToken(req));
      if (!u) return res.status(401).json({ ok: false, error: '未登录或会话已过期' });
      req.user = u;
    }
    if (!req.user) return res.status(401).json({ ok: false, error: '未登录或会话已过期' });
    if (roles.length && roles.indexOf(req.user.role) < 0) {
      return res.status(403).json({ ok: false, error: '当前账号无权执行该操作' });
    }
    next();
  };
}

/* 写接口限流：120 次/分钟/IP 滑动窗口
 * 默认只认 socket 地址，避免客户端自带 X-Forwarded-For 绕过；
 * 部署在可信反向代理后设置 TRUST_PROXY=1，改由 Express 解析可信代理链。 */
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const hits = new Map();
function writeLimiter(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const ip = TRUST_PROXY
    ? (req.ip || (req.socket && req.socket.remoteAddress) || 'local')
    : ((req.socket && req.socket.remoteAddress) || req.ip || 'local');
  const now = Date.now();
  const rec = hits.get(ip) || { list: [] };
  rec.list = rec.list.filter((t) => now - t < 60000);
  if (rec.list.length >= 120) {
    hits.set(ip, rec);
    return res.status(429).json({ ok: false, error: '写操作过于频繁，请稍后再试' });
  }
  rec.list.push(now);
  hits.set(ip, rec);
  if (hits.size > 5000) hits.clear();
  next();
}

function cleanup() {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  const cut = now - 24 * 60 * 60 * 1000;
  db.prepare('DELETE FROM positions WHERE created_at < ?').run(cut);
  db.prepare('DELETE FROM path_history WHERE created_at < ?').run(cut);
  db.prepare('DELETE FROM audit_logs WHERE ts < ?').run(now - 30 * 24 * 60 * 60 * 1000);
}

module.exports = {
  login, logout, sessionOf, readToken, requireAuth, requireRole, writeLimiter,
  audit, userView, cleanup, verifyToken, ROLE_TAB, ROLE_NAME,
  SESSION_MS, REMEMBER_MS, MAX_FAIL, LOCK_MS,
};
