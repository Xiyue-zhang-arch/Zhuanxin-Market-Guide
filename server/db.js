'use strict';
/* 数据访问层：建表、13 个索引、种子导入、内存缓存与字段映射
 * 物理表结构以本文件为准。 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = process.env.ZX_DEMO==='test'?':memory:':path.join(DATA_DIR, process.env.ZX_DEMO ? 'zhuanxin-demo.db' : 'gt-mall.db');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

/* ------------------------------------------------------------------ 建表 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS merchants (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,
  floor_no INTEGER,
  floor_label TEXT,
  area_code TEXT,
  rect TEXT,
  x REAL, z REAL, w REAL, d REAL, area REAL,
  door TEXT,
  open_time TEXT,
  close_time TEXT,
  avg_price REAL,
  capacity INTEGER,
  heat REAL,
  rating REAL,
  current_count INTEGER NOT NULL DEFAULT 0,
  queue_count INTEGER NOT NULL DEFAULT 0,
  wait_minutes REAL NOT NULL DEFAULT 0,
  full INTEGER NOT NULL DEFAULT 0,
  data_source TEXT NOT NULL DEFAULT 'simulation',
  region_points TEXT,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  merchant_id INTEGER,
  product_name TEXT NOT NULL,
  price REAL,
  original_price REAL,
  is_discounted INTEGER NOT NULL DEFAULT 0,
  is_signature INTEGER NOT NULL DEFAULT 0,
  category TEXT,
  image_url TEXT,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS realtime_status (
  merchant_id INTEGER PRIMARY KEY,
  current_count INTEGER NOT NULL,
  queue_count INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  wait_minutes INTEGER NOT NULL,
  rho REAL NOT NULL,
  saturated INTEGER NOT NULL,
  full INTEGER NOT NULL,
  data_source TEXT NOT NULL,
  last_update_time INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS floors (
  floor_no INTEGER PRIMARY KEY,
  name TEXT,
  label TEXT,
  title TEXT,
  plan_image TEXT,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nodes (
  code TEXT PRIMARY KEY,
  type TEXT,
  floor_no INTEGER,
  x REAL, z REAL,
  links TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT,
  user_id INTEGER,
  floor_no INTEGER,
  x REAL, z REAL,
  locate_type TEXT,
  accuracy TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS path_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT,
  user_id INTEGER,
  start_node TEXT,
  end_node TEXT,
  points TEXT,
  distance REAL,
  duration_ms INTEGER,
  floors TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  name TEXT,
  role TEXT NOT NULL,
  pwd_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER,
  role TEXT,
  ip TEXT,
  ua TEXT,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  user_key TEXT,
  role TEXT,
  action TEXT,
  target TEXT,
  detail TEXT,
  ip TEXT,
  ts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS flow_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id INTEGER,
  ts INTEGER NOT NULL,
  current_count INTEGER,
  queue_count INTEGER,
  data_source TEXT
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS facilities (
  id INTEGER PRIMARY KEY,
  type TEXT,
  subtype TEXT,
  name TEXT,
  floor_no INTEGER,
  x REAL, z REAL,
  sort INTEGER,
  node_code TEXT,
  dir TEXT,
  note TEXT
);
`;

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_merchants_floor ON merchants(floor_no)',
  'CREATE INDEX IF NOT EXISTS idx_merchants_category ON merchants(category)',
  'CREATE INDEX IF NOT EXISTS idx_merchants_floor_cat ON merchants(floor_no, category)',
  'CREATE INDEX IF NOT EXISTS idx_products_merchant_sig ON products(merchant_id, is_signature)',
  'CREATE INDEX IF NOT EXISTS idx_realtime_merchant_time ON realtime_status(merchant_id, last_update_time)',
  'CREATE INDEX IF NOT EXISTS idx_nodes_floor_type ON nodes(floor_no, type)',
  'CREATE INDEX IF NOT EXISTS idx_positions_time ON positions(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_positions_user ON positions(user_key)',
  'CREATE INDEX IF NOT EXISTS idx_path_time ON path_history(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(ts)',
  'CREATE INDEX IF NOT EXISTS idx_flow_merchant_ts ON flow_samples(merchant_id, ts)',
  'CREATE INDEX IF NOT EXISTS idx_flow_ts ON flow_samples(ts)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at)',
];

db.exec(SCHEMA);
INDEXES.forEach((sql) => db.exec(sql));

/* ------------------------------------------------------------------ 种子 */
function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM merchants').get().c;
  if (count > 0) return false;

  const seed = process.env.ZX_DEMO ? require('./demo')() : JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  const now = Date.now();

  const insM = db.prepare(`INSERT INTO merchants
    (id,name,category,floor_no,floor_label,area_code,rect,x,z,w,d,area,door,open_time,close_time,
     avg_price,capacity,heat,rating,current_count,queue_count,wait_minutes,full,data_source,
     region_points,data,updated_at)
    VALUES (@id,@name,@category,@floor_no,@floor_label,@area_code,@rect,@x,@z,@w,@d,@area,@door,
     @open_time,@close_time,@avg_price,@capacity,@heat,@rating,@current_count,@queue_count,
     @wait_minutes,@full,@data_source,@region_points,@data,@updated_at)`);

  const insP = db.prepare(`INSERT INTO products
    (id,merchant_id,product_name,price,original_price,is_discounted,is_signature,category,image_url,data,updated_at)
    VALUES (@id,@merchant_id,@product_name,@price,@original_price,@is_discounted,@is_signature,
     @category,@image_url,@data,@updated_at)`);

  const insF = db.prepare(`INSERT OR REPLACE INTO facilities
    (id,type,subtype,name,floor_no,x,z,sort,node_code,dir,note)
    VALUES (@id,@type,@subtype,@name,@floor_no,@x,@z,@sort,@node_code,@dir,@note)`);

  const insN = db.prepare(`INSERT OR REPLACE INTO nodes (code,type,floor_no,x,z,links,data,updated_at)
    VALUES (@code,@type,@floor_no,@x,@z,@links,@data,@updated_at)`);

  const insFl = db.prepare(`INSERT OR REPLACE INTO floors (floor_no,name,label,title,plan_image,data,updated_at)
    VALUES (@floor_no,@name,@label,@title,@plan_image,@data,@updated_at)`);

  const insR = db.prepare(`INSERT OR REPLACE INTO realtime_status
    (merchant_id,current_count,queue_count,capacity,wait_minutes,rho,saturated,full,data_source,last_update_time)
    VALUES (@merchant_id,@current_count,@queue_count,@capacity,@wait_minutes,@rho,@saturated,@full,@data_source,@last_update_time)`);

  const insC = db.prepare('INSERT OR IGNORE INTO categories (name, sort) VALUES (?, ?)');
  const setCfg = db.prepare('INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, ?)');
  const insU = db.prepare(`INSERT INTO users (username,name,role,pwd_hash,salt,status,created_at)
    VALUES (?,?,?,?,?,'active',?)`);

  const seedTx = db.transaction(() => {
    seed.merchants.forEach((m) => {
      insM.run({
        id: m.id, name: m.name, category: m.category || null, floor_no: m.floorNo,
        floor_label: m.floorLabel || null, area_code: m.areaCode || null,
        rect: m.rect ? JSON.stringify(m.rect) : null,
        x: m.x, z: m.z, w: m.w, d: m.d, area: m.area || null,
        door: m.door ? JSON.stringify(m.door) : null,
        open_time: m.openTime || null, close_time: m.closeTime || null,
        avg_price: m.avgPrice || null, capacity: m.capacity || null,
        heat: m.heat != null ? m.heat : null, rating: m.rating != null ? m.rating : null,
        current_count: 0, queue_count: 0, wait_minutes: 0, full: 0,
        data_source: 'simulation',
        region_points: m.region ? JSON.stringify(m.region) : null,
        data: JSON.stringify(m), updated_at: now,
      });
    });

    seed.products.forEach((p) => {
      insP.run({
        id: p.id, merchant_id: p.merchantId, product_name: p.productName,
        price: p.price, original_price: p.originalPrice,
        is_discounted: p.isDiscounted ? 1 : 0, is_signature: p.isSignature ? 1 : 0,
        category: p.category || null, image_url: p.imageUrl || null,
        data: JSON.stringify(p), updated_at: now,
      });
    });

    seed.facilities.forEach((f) => insF.run({
      id: f.id, type: f.type, subtype: f.subtype || null, name: f.name,
      floor_no: f.floorNo, x: f.x, z: f.z, sort: f.seq || 0,
      node_code: f.nodeCode || null, dir: f.direction || null, note: f.desc || null,
    }));

    seed.nodes.forEach((n) => {
      if (n.x == null || n.z == null || n.floorNo == null) return;   // 坐标/楼层缺失的记录不入库
      // 缺编码的节点按「类型_楼层_x_z」补回编码，避免拓扑出现悬挂引用
      if (!n.code) {
        const t = n.type || 'cross';
        const f = n.floorNo != null ? n.floorNo : 1;
        n.code = `${t}_${f}_${Math.round(n.x)}_${Math.round(n.z)}`;
        n.type = t;
      }
      insN.run({
        code: n.code, type: n.type, floor_no: n.floorNo, x: n.x, z: n.z,
        links: JSON.stringify(n.link || []), data: JSON.stringify(n), updated_at: now,
      });
    });

    seed.floors.forEach((f) => insFl.run({
      floor_no: f.no, name: f.name, label: f.label, title: f.title || '',
      plan_image: null, data: JSON.stringify(f), updated_at: now,
    }));

    Object.entries(seed.realtime || {}).forEach(([id, rt]) => insR.run({
      merchant_id: Number(id), current_count: rt.currentCount || 0,
      queue_count: rt.queueCount || 0, capacity: rt.capacity || 0,
      wait_minutes: Math.round(rt.waitMinutes || 0), rho: rt.rho || 0,
      saturated: rt.saturated ? 1 : 0, full: rt.full ? 1 : 0,
      data_source: rt.dataSource || 'simulation', last_update_time: rt.lastUpdate || now,
    }));

    (seed.categories || []).forEach((c, i) => insC.run(c, i));
    setCfg.run('layout', JSON.stringify(seed.layout), now);
    setCfg.run('sim', JSON.stringify(seed.simParams), now);
    setCfg.run('config', JSON.stringify(seed.config), now);

    /* 仅存 scrypt 派生值与盐，源码与数据库均不含明文口令；
       首次部署后请用管理后台重置口令。 */
    const accounts = [
      ['admin', '系统管理员', 'admin', {
        salt: '2158ca81c0d8b3b3ba644fe9041bed5c',
        hash: '961255b65887814ebbcb73fd4ccc0c71d20429d93516ca2cbad367afd7d15453acadb5a4d5e782c2fd8953547982f81c44aca686389c38bf2e4d9998b290c422',
      }],
      ['ops', '运营人员', 'operator', {
        salt: 'e98dffe9d16778cfdc2e0e4ed4eb1b6e',
        hash: '5162d734f928fd6ea170a0e6389dcaf9934c1418b5dea2536db01625bb641d6ced3e248b2ef6182589d3c2ba14306235682b94679b5ff7f4757e2f4c20cc9399',
      }],
      ['guest', '商场顾客', 'guest', {
        salt: 'f019b6921dc6e609ffeffac267eb85b1',
        hash: '4c88d800dc154f58c2c2382ff2b877ed59263465eb4f4400b48db489f3c1ec942d95deffdbfc9d37482245da68ae6b09c16cd105a2a7c47fa27e32ebb37f6797',
      }],
    ];
    accounts.forEach(([u, name, role, cred]) => {
      insU.run(u, name, role, cred.hash, cred.salt, now);
    });
  });

  seedTx();

  // 种子里的实时读数同步到 merchants 冗余列（助手直接读冗余列）
  db.exec(`UPDATE merchants SET
    current_count = COALESCE((SELECT current_count FROM realtime_status r WHERE r.merchant_id = merchants.id), 0),
    queue_count   = COALESCE((SELECT queue_count   FROM realtime_status r WHERE r.merchant_id = merchants.id), 0),
    wait_minutes  = COALESCE((SELECT wait_minutes  FROM realtime_status r WHERE r.merchant_id = merchants.id), 0),
    full          = COALESCE((SELECT full          FROM realtime_status r WHERE r.merchant_id = merchants.id), 0)`);
  return true;
}

seedIfEmpty();

/* ------------------------------------------------------------------ 缓存 */
let dataVersion = 0;

const cache = {
  layout: {},
  merchants: [],
  merchantById: new Map(),
  floors: [],
  nodes: [],
  nodeByCode: new Map(),
  facilities: [],
  categories: [],
  sim: {},
};

function readConfig(key, fallback) {
  const row = db.prepare('SELECT value FROM config WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch (e) { return fallback; }
}

function writeConfig(key, value) {
  db.prepare('INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, ?)')
    .run(key, JSON.stringify(value), Date.now());
}

function bumpVersion() { dataVersion += 1; }

function rebuildCache() {
  bumpVersion();
  cache.layout = readConfig('layout', {});
  cache.sim = readConfig('sim', {});

  cache.merchants = db.prepare('SELECT * FROM merchants ORDER BY id').all().map(rowToMerchant);
  cache.merchantById = new Map(cache.merchants.map((m) => [m.id, m]));

  cache.floors = db.prepare('SELECT * FROM floors ORDER BY floor_no').all().map((r) => {
    const f = JSON.parse(r.data);
    if (r.plan_image) f.planImage = r.plan_image;
    return f;
  });

  cache.nodes = db.prepare('SELECT * FROM nodes').all().map((r) => {
    const n = JSON.parse(r.data);
    // 以表列为准，JSON 仅作补充：避免历史数据缺字段导致前端读到 undefined
    n.code = r.code; n.type = r.type; n.floorNo = r.floor_no; n.x = r.x; n.z = r.z;
    n.link = JSON.parse(r.links);
    return n;
  });
  cache.nodeByCode = new Map(cache.nodes.map((n) => [n.code, n]));

  cache.facilities = db.prepare('SELECT * FROM facilities ORDER BY floor_no, sort').all().map((r) => ({
    id: r.id, type: r.type, subtype: r.subtype, name: r.name, floorNo: r.floor_no,
    x: r.x, z: r.z, seq: r.sort, nodeCode: r.node_code, direction: r.dir, desc: r.note,
  }));

  cache.categories = db.prepare('SELECT name FROM categories ORDER BY sort').all().map((r) => r.name);
}

/* 产品占位图是内联 SVG（种子数据自带，白→浅色渐变）。深色界面上它会变成白砖，
   且白字压在上面不可读。这里在读取时统一把占位图的色值换成深色玻璃。 */
const SVG_TONES = [
  [/%23FFFFFF/gi, '%2326262E'],
  [/%23FFF3E0/gi, '%231A1A20'],
  [/%23E8F5E9/gi, '%231A1A20'],
  [/%23FCE4EC/gi, '%231A1A20'],
  [/%23FFF8E1/gi, '%231A1A20'],
  [/%23EEF5FB/gi, '%231A1A20'],
  [/%231F4E79/gi, '%23E9EAEE'],
  [/%235A6B85/gi, '%23B9BAC1'],
  [/%239AA9BE/gi, '%236E7078'],
];

function toneImageUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (url.indexOf('data:image/svg') !== 0) return url;
  let out = url;
  SVG_TONES.forEach(([re, to]) => { out = out.replace(re, to); });
  return out;
}

/* 34px 的缩略图里塞 320×240 的整幅示意图，缩下来只剩噪点。
   这里按「首字徽标」重绘：深色底 + 居中大字，缩到 34px 仍能认出是哪个产品。 */
function productBadge(name, cat) {
  const first = String(name || '荐').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').slice(0, 1) || '荐';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240">'
    + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
    + '<stop offset="0" stop-color="#2A2A33"/><stop offset="1" stop-color="#141418"/></linearGradient></defs>'
    + '<rect width="320" height="240" fill="url(#g)"/>'
    + '<circle cx="160" cy="104" r="62" fill="#FFFFFF" opacity="0.07"/>'
    + '<text x="160" y="126" font-size="104" text-anchor="middle" fill="#EDEEF2" font-family="Microsoft YaHei,sans-serif">' + first + '</text>'
    + '<text x="160" y="206" font-size="22" text-anchor="middle" fill="#7A7C84" font-family="Microsoft YaHei,sans-serif">' + (cat || '') + '</text>'
    + '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function rowToProduct(r) {
  const p = JSON.parse(r.data);
  if (p.soldOutDay && p.soldOutDay !== new Date(Date.now()+28800000).toISOString().slice(0,10)) p.soldOut = false;
  if (p.imageUrl && String(p.imageUrl).indexOf('data:image/svg') === 0) {
    p.imageUrl = productBadge(p.productName, p.category);   // 占位图按深色重绘
  } else if (p.imageUrl) {
    p.imageUrl = toneImageUrl(p.imageUrl);
  }
  return p;
}

function rowToMerchant(r) {
  const m = JSON.parse(r.data);
  m.id = r.id;
  if (r.region_points) m.region = JSON.parse(r.region_points);
  m.currentCount = r.current_count;
  m.queueCount = r.queue_count;
  m.waitMinutes = r.wait_minutes;
  m.full = !!r.full;
  m.dataSource = r.data_source;
  m.updatedAt = r.updated_at;
  return m;
}

/* 楼层标高：B1=-4.5、1F=0、2F=4.5；地下层按 no×4.5，地上层按 (no-1)×4.5 */
function floorBaseY(no) {
  const n = Number(no);
  return (n >= 1 ? n - 1 : n) * 4.5;
}

/* 邻接关系对称化：拓扑是 n:n 邻接，边必须双向可达，否则 A* 会出现单侧死路。
 * 只在发现缺失反向边时写库，正常启动无额外 I/O。 */
function ensureSymmetricTopology() {
  const rows = db.prepare('SELECT code, links FROM nodes').all();
  const map = new Map();
  rows.forEach((r) => {
    try { map.set(r.code, new Set(JSON.parse(r.links))); } catch (e) { map.set(r.code, new Set()); }
  });
  // 先剪掉指向不存在节点的悬挂边
  const dangling = [];
  map.forEach((set, code) => {
    Array.from(set).forEach((nb) => {
      if (!map.has(nb)) { set.delete(nb); dangling.push(code); }
    });
  });

  const patch = dangling.slice();
  map.forEach((set, code) => {
    set.forEach((nb) => {
      if (!map.has(nb)) return;
      const back = map.get(nb);
      if (!back.has(code)) {
        back.add(code);
        patch.push(nb);
      }
    });
  });
  const uniq = Array.from(new Set(patch));
  const upd = db.prepare('UPDATE nodes SET links = ?, updated_at = ? WHERE code = ?');
  const tx = db.transaction(() => {
    uniq.forEach((code) => upd.run(JSON.stringify(Array.from(map.get(code))), Date.now(), code));
  });
  if (uniq.length) {
    tx();
    console.log(`[db] 拓扑对称化：补全 ${uniq.length} 个节点的反向邻接边`);
  }
}

db.prepare('DELETE FROM nodes WHERE code IS NULL').run();
ensureSymmetricTopology();
rebuildCache();

module.exports = {
  db, DB_FILE, DATA_DIR,
  cache, rebuildCache, rowToMerchant, rowToProduct, toneImageUrl,
  readConfig, writeConfig, floorBaseY,
  version: () => dataVersion,
  bumpVersion,
  symmetrizeTopology: ensureSymmetricTopology,
  listTables() {
    return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  },
  listIndexes() {
    return db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  },
};
