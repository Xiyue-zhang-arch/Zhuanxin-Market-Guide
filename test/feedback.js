const assert = require('node:assert/strict')
const sharp = require('sharp')
const QR = require('jsqr')
const { once } = require('node:events')
async function decode(image) {
  const { data, info } = await sharp(Buffer.from(image.split(',')[1], 'base64'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const qr = QR(new Uint8ClampedArray(data), info.width, info.height)
  assert(qr, 'Unreadable QR')
  return qr.data
}
module.exports = async function ({ api, base, admin, a, b }) {
  const path = 'market/comments'
  const call = (p, body, actor, status) => api(path + p, body, actor, status)
  const form = async () => {
    const form = new FormData()
    form.append('image', await (await fetch(base + '/sample/5000.png')).blob(), 'sample.png')
    return form
  }
  const account = { username: 'buyer01', password: 'LocalGuestTest1' }
  await api('register', account)
  const token = (await api('auth/login', account)).token
  const read = (user) => call('?shop=1000', undefined, user)
  const data = { shop: 1000, scores: [5, 4, 5, 4], body: '鲜花饼有现烤的，店家提醒了保质期。' }
  await call('', data, '', 401)
  await call('', data, a, 403)
  await call('', data, admin, 403)
  await call('', { ...data, scores: [6, 0, 3.1] }, token, 400)
  await call('', { ...data, body: ' ' }, token, 400)
  await call('', { ...data, images: ['fake'] }, token, 400)
  const bad = new FormData()
  bad.append('image', new Blob(['bad']), 'invalid.png')
  await call('/photo', bad, token, 400)
  const key = (await call('/photo', await form(), token)).data.url
  await call('', { ...data, images: [key] }, b, 400)
  const entry = await call('', { ...data, images: [key] }, token, 201)
  const e = '/' + entry.id
  await call('', data, token, 409)
  await call(e + '/like', { liked: true }, b, 404)
  await call(e + '/moderate', { action: 'approve' }, token, 403)
  await call('/queue', undefined, b, 403)
  assert.equal((await read()).items.length, 0)
  assert.equal((await read()).summary.score, null)
  assert.equal((await read(token)).mine.state, 'pending')
  const image = base + '/api/market/comments/media/' + key
  assert.equal((await fetch(image)).status, 404)
  assert.equal((await fetch(image, { headers: { Authorization: 'Bearer ' + admin } })).status, 200)
  await call(e + '/moderate', { action: 'approve' }, admin)
  await call(e + '/moderate', { action: 'reject', reason: '过期操作' }, admin, 409)
  const visible = await read()
  assert.equal(visible.summary.score, 4.5)
  assert.deepEqual(visible.summary.scores, data.scores)
  assert.equal((await api('market/shop/1000')).reviews.score, 4.5)
  assert(!JSON.stringify(visible).includes('buyer01'))
  assert.equal((await fetch(image)).headers.get('content-type'), 'image/jpeg')
  await call(e + '/like', { liked: true }, token, 403)
  for (const liked of [true, true, false, true]) {
    assert.equal((await call(e + '/like', { liked }, b)).likes, Number(liked))
  }
  const reply = { body: '谢谢反馈，欢迎再来。' }
  await call(e + '/reply', reply, b, 403)
  const r = await call(e + '/reply', reply, a, 201)
  await call(e + '/reply', reply, a, 409)
  assert.equal((await read()).items[0].reply, undefined)
  assert.equal((await read(a)).items[0].reply.state, 'pending')
  await call('/' + r.id + '/moderate', { action: 'approve' }, admin)
  assert.equal((await read()).items[0].reply.body, reply.body)
  const report = { reason: '不实内容' }
  await call('/' + r.id + '/report', report, token)
  await call('/' + r.id + '/moderate', { action: 'hide', reason: '测试下架' }, admin)
  assert.equal((await read()).items[0].reply, undefined)
  await call(e + '/report', report, b)
  await call(e + '/report', report, b, 409)
  assert.equal((await call('/queue?mode=reports', undefined, admin)).items.length, 1)
  await call(e + '/moderate', { action: 'keep' }, admin)
  assert.equal((await call('/queue?mode=reports', undefined, admin)).items.length, 0)
  await call(e + '/withdraw', {}, b, 403)
  await call(e + '/moderate', { action: 'hide', reason: '测试撤下' }, admin)
  assert.equal((await fetch(image)).status, 404)
  assert.equal((await read()).summary.total, 0)
  assert.equal((await read(token)).mine.reason, '测试撤下')
  await call(e + '/withdraw', {}, token)
  for (let i = 1; i < 10; i++) {
    const repeat = await call('', data, token, 201)
    await call('/' + repeat.id + '/withdraw', {}, token)
  }
  await call('', data, token, 429)
  const proxy = require('../server/phone-lan')(Number(process.env.PORT))
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  try {
    let credentials = ''
    const phone = (route, body) => {
      const multipart = body instanceof FormData
      return fetch('http://127.0.0.1:' + proxy.address().port + '/api/market/comments' + route, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(!multipart && { 'Content-Type': 'application/json' }),
          'x-feedback-preview': credentials,
        },
        body: multipart ? body : JSON.stringify(body),
      })
    }
    assert.equal((await phone('', data)).status, 403)
    assert.equal((await phone('/invite', {})).status, 403)
    assert.equal((await phone('/queue')).status, 403)
    const { image } = await call('/invite', {}, admin)
    const scan = await decode(image)
    assert(scan.startsWith('ZX-COMMENT:'))
    const payload = { code: scan.slice('ZX-COMMENT:'.length) }
    const paired = await phone('/pair', payload)
    assert.equal(paired.status, 200)
    credentials = (await paired.json()).token
    assert.equal((await phone('/pair', payload)).status, 403)
    const attachment = await phone('/photo', await form())
    assert.equal(attachment.status, 200)
    const submit = await phone('', { ...data, images: [(await attachment.json()).data.url] })
    assert.equal(submit.status, 201)
    assert.equal((await (await phone('?shop=1000')).json()).mine.state, 'pending')
    assert.equal((await phone('/1/moderate', { action: 'approve' })).status, 403)
    await call('/invite', { revoke: true }, admin)
    assert.equal((await phone('?shop=1000')).status, 401)
  } finally {
    proxy.close()
  }
  console.log('Feedback lifecycle, moderation, temporary QR grant, uploads and privacy checks OK')
}
