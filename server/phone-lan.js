// Only the visitor guide and administrator-paired test comments reach this proxy.
// Account logins, merchant writes and admin calls always stay on the computer.
const http = require('node:http')
const fs = require('node:fs')
const host = process.argv[2]
const config = __dirname + '/../miniprogram/utils/lan.js'
const save = (url) => fs.writeFileSync(config, 'module.exports = ' + JSON.stringify(url) + '\n')
function createGuide(port = 38620) {
  return http.createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    const feed = path === '/api/market/comments'
    const photo = path === '/api/market/comments/photo'
    const pair = path === '/api/market/comments/pair'
    const read =
      req.method === 'GET' &&
      /^\/(api\/market\/(catalog|shop\/\d+|plan|qr|comments(?:\/media\/[0-9a-f]{48})?)|sample\/\d+\.png|zx\/produce\/\d+\.png)$/.test(
        path,
      )
    const write =
      req.method === 'POST' &&
      /^\/api\/market\/comments(?:\/(pair|leave|photo|discard|\d+\/(like|report|withdraw)))?$/.test(
        req.url,
      )
    const token = req.headers['x-feedback-preview']
    if (!read && !write) return res.writeHead(403).end()
    if (write && !pair && !/^[a-f0-9]{48}$/.test(token || '')) return res.writeHead(403).end()
    res.setHeader('Cache-Control', 'no-store')
    const source = req.socket.remoteAddress === req.socket.localAddress ? 'local' : 'lan'
    res.on('finish', () =>
      console.log(
        new Date().toISOString(),
        source,
        req.method,
        path.includes('/media/') ? 'comment media' : path,
        res.statusCode,
      ),
    )
    try {
      const target = new URL('http://127.0.0.1:' + port + path)
      if (read) {
        const params = new URL(req.url, 'http://localhost').searchParams
        for (const k of [
          'from',
          'to',
          'category',
          'q',
          'code',
          'facility',
          'facilityType',
          'submit',
          'shop',
          'before',
        ]) {
          if (params.has(k)) target.searchParams.set(k, params.get(k))
        }
      }
      const headers = {}
      if ((feed || write) && token) headers['x-feedback-preview'] = token
      const options = {
        method: req.method,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      }
      if (write) {
        const type = req.headers['content-type'] || ''
        if (!(photo ? /^multipart\/form-data;/i : /^application\/json(;|$)/i).test(type))
          return res.writeHead(415).end()
        headers['content-type'] = type
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > (photo ? 5300000 : 8192)) return res.writeHead(413).end()
          chunks.push(chunk)
        }
        options.body = Buffer.concat(chunks)
      }
      const upstream = await fetch(target, options)
      const bytes = Buffer.from(await upstream.arrayBuffer())
      res.writeHead(upstream.status, {
        'content-type': upstream.headers.get('content-type') || 'application/json',
      })
      res.end(bytes)
    } catch {
      res.writeHead(502, { 'content-type': 'application/json' }).end('{"error":"Start npm run market"}')
    }
  })
}
module.exports = createGuide
if (require.main === module) {
  if (host === 'off') {
    save('')
    process.exit()
  }
  if (
    !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    !Object.values(require('os').networkInterfaces())
      .flat()
      .some((i) => i.address === host)
  )
    throw Error('Choose the PC private IPv4 on a trusted hotspot')
  createGuide().listen(38621, host, () => {
    const base = 'http://' + host + ':38621'
    save(base)
    console.log(base + '/api/market/catalog')
  })
  process.on('SIGINT', () => {
    save('')
    process.exit()
  })
}
