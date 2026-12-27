// Public projection, reviewer queue and shop ownership share the market SQLite store.
const express = require('express')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { db, cache } = require('../db')
const { sessionOf, readToken, requireRole, audit } = require('../auth')
const sql = (s) => db.prepare(s)
db.exec(fs.readFileSync(path.join(__dirname, '../migrations/002-comments.sql'), 'utf8'))
const day = 86400000
const pendingTTL = day
function purge() {
  sql('DELETE FROM feedback_images WHERE entry IS NULL AND created<?').run(Date.now() - pendingTTL)
  sql('DELETE FROM feedback_withdrawals WHERE created<?').run(Date.now() - day)
}
purge()
setInterval(purge, 3600000).unref()
const fail = (s, error, status = 400) => s.status(status).json({ error, message: error })
const text = (v, max = 300) =>
  typeof v === 'string' && v.trim().length <= max && !/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)
    ? v.trim()
    : ''
const scores = ['fresh', 'price', 'service', 'clean']
const reasons = ['广告引流', '辱骂攻击', '不实内容', '泄露隐私', '其他违规']
const owner = (shop) =>
  sql("SELECT user_id FROM claims WHERE shop=? AND status='approved'").get(shop)?.user_id
const byId = (id) => sql('SELECT * FROM feedback WHERE id=?').get(id)
const images = (id) =>
  sql('SELECT key FROM feedback_images WHERE entry=? ORDER BY rowid')
    .all(id)
    .map((p) => '/api/market/comments/media/' + p.key)
const visible = (row) =>
  row?.state === 'approved' && (!row.parent || byId(row.parent)?.state === 'approved')
function summary(shop) {
  const row = sql(`SELECT count(*) AS total,avg(fresh) AS fresh,avg(price) AS price,
   avg(service) AS service,avg(clean) AS clean,avg((fresh+price+service+clean)/4.0) AS average
   FROM feedback WHERE shop=? AND state='approved' AND parent IS NULL`).get(shop)
  const rounded = (v) => (v == null ? null : Math.round(v * 10) / 10)
  return { total: row.total, score: rounded(row.average), scores: scores.map((k) => rounded(row[k])) }
}
function detail(row, actor, owns) {
  const own = actor === row.actor
  const item = { id: row.id, body: row.body, created: row.created, own, state: row.state }
  if (own && row.state === 'rejected') item.reason = row.reason
  item.reported =
    !!actor && !!sql('SELECT 1 FROM feedback_reports WHERE entry=? AND actor=?').get(row.id, actor)
  if (row.parent) return item
  item.scores = scores.map((k) => row[k])
  item.score = Math.round(item.scores.reduce((a, b) => a + b, 0) * 2.5) / 10
  item.images = row.state === 'approved' ? images(row.id) : []
  const { likes, liked } = sql(
    'SELECT count(*) likes,max(actor=?) liked FROM feedback_likes WHERE entry=?',
  ).get(actor, row.id)
  item.likes = likes
  item.liked = !!liked
  const reply = sql(
    `SELECT * FROM feedback WHERE parent=? AND (state='approved' OR (actor=? AND ?=1)) ORDER BY state='approved' DESC,id DESC LIMIT 1`,
  ).get(row.id, actor, Number(owns))
  if (reply && row.state === 'approved') item.reply = detail(reply, actor, owns)
  return item
}
// Only QR grants issued by an administrator can create temporary phone visitors.
// Never forward an administrator, merchant or normal account token over the preview proxy.
let ticket
const visitors = new Map()
const random = () => crypto.randomBytes(24).toString('hex')
function expire() {
  for (const [key, v] of visitors) if (v.until <= Date.now()) visitors.delete(key)
}
const admin = requireRole('admin')
const router = express.Router()
router.use((q, s, next) => {
  s.set('Cache-Control', 'private, no-store')
  if (q.query.token != null) return fail(s, '请使用请求头登录', 401)
  next()
})
router.post('/invite', admin, async (q, s) => {
  if (q.body?.revoke === true) {
    ticket = null
    visitors.clear()
    audit(q.user, '关闭手机试评', 'feedback', '清除临时授权', q.ip)
    return s.json({ ok: true })
  }
  try {
    const code = random()
    const image = await require('qrcode').toDataURL('ZX-COMMENT:' + code, { scale: 6, margin: 4 })
    ticket = { code, until: Date.now() + 120000 }
    audit(q.user, '生成试评码', 'feedback', '一次性授权', q.ip)
    s.json({ image, expires: ticket.until })
  } catch {
    fail(s, '无法生成试评码', 500)
  }
})
router.post('/pair', (q, s) => {
  if (!ticket || ticket.until <= Date.now() || q.body?.code !== ticket.code)
    return fail(s, '试评码无效或已过期', 403)
  ticket = null
  expire()
  const token = random(),
    until = Date.now() + 1800000
  visitors.set(token, { actor: 'phone:' + random(), until })
  s.json({ token, until })
})
router.use((q, s, next) => {
  const key = q.get('x-feedback-preview')
  const user = key ? null : sessionOf(readToken(q))
  expire()
  const visitor = visitors.get(key)
  if (key && !visitor) return fail(s, '手机试评授权已过期，请重新扫码', 401)
  q.actor = visitor?.actor || (user?.role === 'guest' && user.username !== 'guest' ? 'u:' + user.id : '')
  q.account = user
  next()
})
const isOwner = (q, shop) => !!q.account && owner(shop) === q.account.id
router.get('/', (q, s) => {
  const shop = Number(q.query.shop),
    m = cache.merchantById.get(shop)
  if (!m) return fail(s, '摊位不存在', 404)
  const cursor = Number(q.query.before || Number.MAX_SAFE_INTEGER)
  if (!Number.isSafeInteger(cursor) || cursor < 1) return fail(s, '分页参数错误')
  const owns = isOwner(q, shop),
    actor = q.actor
  const rows = sql(`SELECT * FROM feedback WHERE shop=? AND parent IS NULL AND state='approved'
    AND id<? ORDER BY id DESC LIMIT 11`).all(shop, cursor)
  const mine =
    actor &&
    sql(
      'SELECT * FROM feedback WHERE shop=? AND parent IS NULL AND actor=? ORDER BY id DESC LIMIT 1',
    ).get(shop, actor)
  s.json({
    shop: m.name,
    summary: summary(shop),
    viewer: owns ? 'owner' : actor ? 'visitor' : q.account ? 'restricted' : 'anonymous',
    mine: mine ? detail(mine, actor, owns) : null,
    more: rows.length > 10,
    items: rows.slice(0, 10).map((r) => detail(r, actor, owns)),
  })
})
router.get('/media/:key', (q, s) => {
  const file = sql('SELECT entry,jpeg FROM feedback_images WHERE key=?').get(q.params.key)
  if (!file?.entry || !(visible(byId(file.entry)) || q.account?.role === 'admin'))
    return s.sendStatus(404)
  s.type('image/jpeg').send(file.jpeg)
})
router.get('/queue', admin, (q, s) => {
  const mode = q.query.mode || 'pending'
  const condition = {
    pending: "f.state='pending'",
    reports:
      "f.state='approved' AND EXISTS(SELECT 1 FROM feedback_reports WHERE entry=f.id AND resolved IS NULL)",
    published: "f.state='approved'",
  }[mode]
  if (!['pending', 'reports', 'published'].includes(mode)) return fail(s, '无效筛选')
  const cursor = Number(q.query.before || Number.MAX_SAFE_INTEGER)
  if (!Number.isSafeInteger(cursor)) return fail(s, '分页参数错误')
  const rows = sql(`SELECT f.id,f.shop,f.parent,f.body,f.created,f.state,p.body AS original,
  m.name AS name, (f.fresh+f.price+f.service+f.clean)/4.0 AS score
  FROM feedback f LEFT JOIN feedback p ON p.id=f.parent JOIN merchants m ON m.id=f.shop
  WHERE ${condition} AND (p.state='approved' OR f.parent IS NULL) AND f.id<? ORDER BY f.id DESC LIMIT 16`).all(
    cursor,
  )
  s.json({
    more: rows.length > 15,
    items: rows
      .slice(0, 15)
      .map((row) => ({
        ...row,
        images: images(row.id),
        reports: sql(
          'SELECT reason, count(*) AS count FROM feedback_reports WHERE entry=? AND resolved IS NULL GROUP BY reason',
        ).all(row.id),
      })),
  })
})
router.post('/:id/moderate', admin, (q, s) => {
  const row = byId(q.params.id)
  const { action, reason } = q.body || {}
  if (!row || (row.parent && !visible(byId(row.parent)))) return fail(s, '内容已失效', 409)
  const pending = row.state === 'pending'
  const reported = sql('SELECT 1 FROM feedback_reports WHERE entry=? AND resolved IS NULL').get(row.id)
  if (
    !(
      pending
        ? ['approve', 'reject']
        : row.state === 'approved'
          ? ['hide', ...(reported ? ['keep'] : [])]
          : []
    ).includes(action)
  )
    return fail(s, '审核状态已变化，请刷新', 409)
  if (action === 'approve') {
    const current = 'u:' + owner(row.shop)
    if (row.parent ? row.actor !== current : row.actor === current)
      return fail(s, '摊主身份有变化，请驳回', 409)
  }
  const removed = action === 'reject' || action === 'hide'
  const note = removed ? text(reason, 80) : ''
  if (removed && !note) return fail(s, '请填写处理原因，最多80字')
  db.transaction(() => {
    sql('UPDATE feedback SET state=?,reason=? WHERE id=?').run(
      removed ? 'rejected' : 'approved',
      note,
      row.id,
    )
    sql('UPDATE feedback_reports SET resolved=? WHERE entry=? AND resolved IS NULL').run(
      Date.now(),
      row.id,
    )
    if (removed) {
      sql('DELETE FROM feedback_images WHERE entry=?').run(row.id)
      sql('DELETE FROM feedback WHERE parent=?').run(row.id)
    }
    audit(q.user, '评价审核', String(row.id), action + ' ' + note, q.ip)
  })()
  s.json({ ok: true })
})
router.use((q, s, next) => (q.actor ? next() : fail(s, '请使用独立顾客账号登录', q.account ? 403 : 401)))
router.post('/leave', (q, s) => {
  visitors.delete(q.get('x-feedback-preview'))
  s.json({ ok: true })
})
function addPhoto(upload, convert) {
  router.post('/photo', (q, s) =>
    upload(q, s, async (err) => {
      if (err || !q.file) return fail(s, '请选择一张不超过 5 MB 的图片')
      let jpeg
      try {
        jpeg = await (await convert(q.file.buffer, 1080)).toBuffer()
      } catch {
        return fail(s, '请选择有效的 JPG、PNG 或 WebP 图片')
      }
      try {
        if (
          sql('SELECT count(*) n FROM feedback_images WHERE actor=? AND entry IS NULL').get(q.actor).n >=
          12
        )
          return fail(s, '待提交图片过多，请先提交或删除图片', 429)
        const key = random()
        sql('INSERT INTO feedback_images(key,actor,created,jpeg) VALUES(?,?,?,?)').run(
          key,
          q.actor,
          Date.now(),
          jpeg,
        )
        s.json({ code: 0, data: { url: key } })
      } catch {
        fail(s, '图片保存失败', 500)
      }
    }),
  )
}
router.post('/discard', (q, s) => {
  sql('DELETE FROM feedback_images WHERE key=? AND actor=? AND entry IS NULL').run(
    text(q.body?.key, 48),
    q.actor,
  )
  s.json({ ok: true })
})
router.post('/', (q, s) => {
  const { shop, scores: values, images: keys = [] } = q.body || {}
  const body = text(q.body?.body)
  if (!cache.merchantById.has(shop)) return fail(s, '摊位不存在', 404)
  if (isOwner(q, shop)) return fail(s, '不能评价自己的摊位', 403)
  if (!body) return fail(s, '评价请填写 1 至 300 字，不含尖括号')
  if (
    !Array.isArray(values) ||
    values.length !== 4 ||
    !values.every((x) => Number.isInteger(x) && x >= 1 && x <= 5)
  )
    return fail(s, '请完成四项 1 至 5 星评分')
  if (
    !Array.isArray(keys) ||
    keys.length > 3 ||
    new Set(keys).size !== keys.length ||
    !keys.every(
      (k) =>
        typeof k === 'string' &&
        /^[0-9a-f]{48}$/.test(k) &&
        sql('SELECT 1 FROM feedback_images WHERE key=? AND actor=? AND entry IS NULL AND created>?').get(
          k,
          q.actor,
          Date.now() - pendingTTL,
        ),
    )
  )
    return fail(s, '图片无效或已过期，请重新选择')
  if (
    sql("SELECT 1 FROM feedback WHERE shop=? AND actor=? AND parent IS NULL AND state<>'rejected'").get(
      shop,
      q.actor,
    )
  )
    return fail(s, '该摊位已有你的评价', 409)
  const since = Date.now() - day
  const active = sql(
    'SELECT count(*) n FROM feedback WHERE actor=? AND parent IS NULL AND created>?',
  ).get(q.actor, since).n
  const withdrawn = sql('SELECT count(*) n FROM feedback_withdrawals WHERE actor=? AND created>?').get(
    q.actor,
    since,
  ).n
  if (active + withdrawn >= 10) return fail(s, '24 小时内评价次数已达上限', 429)
  const id = db.transaction(() => {
    const entry = sql(
      'INSERT INTO feedback(shop,actor,body,fresh,price,service,clean,created) VALUES(?,?,?,?,?,?,?,?)',
    ).run(shop, q.actor, body, ...values, Date.now()).lastInsertRowid
    for (const key of keys) sql('UPDATE feedback_images SET entry=? WHERE key=?').run(entry, key)
    return entry
  })()
  s.status(201).json({ id, state: 'pending' })
})
router.post('/:id/withdraw', (q, s) => {
  const changed = sql('DELETE FROM feedback WHERE id=? AND actor=?').run(q.params.id, q.actor).changes
  if (!changed) return fail(s, '只能删除自己的内容', 403)
  s.json({ ok: true })
})
router.post('/:id/like', (q, s) => {
  const item = byId(q.params.id)
  if (!visible(item) || item.parent) return fail(s, '评价不存在', 404)
  if (item.actor === q.actor || isOwner(q, item.shop)) return fail(s, '不能为自己或自己的摊位点赞', 403)
  if (typeof q.body?.liked !== 'boolean') return fail(s, '点赞状态无效')
  if (q.body.liked) sql('INSERT OR IGNORE INTO feedback_likes VALUES(?,?)').run(item.id, q.actor)
  else sql('DELETE FROM feedback_likes WHERE entry=? AND actor=?').run(item.id, q.actor)
  s.json({
    liked: q.body.liked,
    likes: sql('SELECT count(*) n FROM feedback_likes WHERE entry=?').get(item.id).n,
  })
})
router.post('/:id/report', (q, s) => {
  const item = byId(q.params.id),
    reason = q.body?.reason
  if (!visible(item)) return fail(s, '内容不存在', 404)
  if (item.actor === q.actor) return fail(s, '不能举报自己的内容', 403)
  if (!reasons.includes(reason)) return fail(s, '请选择举报原因')
  if (
    !sql('INSERT OR IGNORE INTO feedback_reports(entry,actor,reason,created) VALUES(?,?,?,?)').run(
      item.id,
      q.actor,
      reason,
      Date.now(),
    ).changes
  )
    return fail(s, '已经举报过该内容', 409)
  s.json({ ok: true })
})
router.post('/:id/reply', (q, s) => {
  const item = byId(q.params.id),
    body = text(q.body?.body, 200)
  if (!visible(item) || item.parent) return fail(s, '评价不存在', 404)
  if (!isOwner(q, item.shop)) return fail(s, '仅当前摊主可以回复', 403)
  if (!body) return fail(s, '回复请填写 1 至 200 字，不含尖括号')
  const result = sql(
    'INSERT OR IGNORE INTO feedback(shop,parent,actor,body,created) VALUES(?,?,?,?,?)',
  ).run(item.shop, item.id, q.actor, body, Date.now())
  if (!result.changes) return fail(s, '已有回复或正在审核', 409)
  s.status(201).json({ id: result.lastInsertRowid, state: 'pending' })
})
module.exports = { router, summary, addPhoto }
