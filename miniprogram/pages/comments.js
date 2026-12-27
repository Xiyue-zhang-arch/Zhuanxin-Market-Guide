const f = require('../utils/feedback')
const u = require('../utils/util')
const { api, warn } = require('../utils/api')
const blank = () => ({ ratings: [0, 0, 0, 0], body: '', photos: [] })
const format = (item) => ({
  ...item,
  date: u.formatTime(new Date(item.created)).slice(0, 10),
  photos: item.images.map(u.toImageUrl),
  mark: '★★★★★'.slice(0, Math.round(item.score)) + '☆☆☆☆☆'.slice(Math.round(item.score)),
})
Page({
  data: {
    shop: '',
    dimensions: f.dimensions,
    stars: [1, 2, 3, 4, 5],
    ...blank(),
    summary: { total: 0, scores: [] },
    rows: [],
    viewer: 'anonymous',
    mine: null,
    more: false,
    editing: false,
    auth: false,
    replyId: 0,
    replyText: '',
    user: '',
    password: '',
    busy: false,
    failed: '',
    lan: f.lan,
    readOnly: false,
    loading: true,
  },
  onLoad({ id, name }) {
    this.id = Number(id)
    this.key = 'feedbackDraft:' + this.id
    const draft = wx.getStorageSync(this.key)
    this.setData({
      shop: name ? decodeURIComponent(name) : '摊位',
      readOnly: u.offline || f.staging,
      ...(draft ? { ratings: draft.ratings, body: draft.body, draft: true } : {}),
    })
    return this.load()
  },
  async onPullDownRefresh() {
    try {
      if (!this.data.busy) await this.load()
    } finally {
      wx.stopPullDownRefresh()
    }
  },
  async load(next = false) {
    if (this.data.readOnly) {
      this.setData({ loading: false })
      return
    }
    const seq = (this.seq = (this.seq || 0) + 1)
    this.setData({ loading: true, failed: '' })
    try {
      const { rows } = this.data
      const cursor = next && rows.length ? '&before=' + rows[rows.length - 1].id : ''
      const payload = await f.request('?shop=' + this.id + cursor)
      if (seq !== this.seq) return
      const { viewer, shop, summary, mine, more, items } = payload
      const changed = this.data.viewer !== viewer
      const account = u.getAuthUser()
      this.setData({
        viewer,
        shop,
        summary,
        mine: mine ? format(mine) : null,
        more,
        rows: (next && !changed ? rows : []).concat(items.map(format)),
        account: f.lan ? '临时试评' : account?.username || '',
        ...(changed ? { replyId: 0, replyText: '', photos: [] } : {}),
      })
    } catch (e) {
      if (seq !== this.seq) return
      this.setData({
        failed: e.message,
        more: false,
        viewer: 'anonymous',
        rows: [],
        mine: null,
        replyId: 0,
        photos: [],
        summary: { total: 0, scores: [] },
      })
    } finally {
      if (seq === this.seq) this.setData({ loading: false })
    }
  },
  retry() {
    return this.load()
  },
  more() {
    if (this.data.more && !this.data.loading) return this.load(true)
  },
  async run(fn) {
    if (this.data.busy) return
    this.setData({ busy: true })
    try {
      await fn()
    } catch (e) {
      warn(e.message || '请重试')
      if (
        this.data.viewer !== 'anonymous' &&
        ((!f.lan && !u.getAuthToken()) || /过期|登录/.test(e.message))
      )
        await this.load()
    } finally {
      this.setData({ busy: false })
    }
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },
  rate(e) {
    const { row, value } = e.currentTarget.dataset,
      ratings = this.data.ratings.slice()
    ratings[row] = Number(value)
    this.setData({ ratings })
  },
  write() {
    if (this.data.busy) return
    this.setData({ editing: !this.data.editing, replyId: 0 })
  },
  signIn() {
    if (this.data.busy) return
    this.setData({ auth: !this.data.auth })
    wx.pageScrollTo({ scrollTop: 0, duration: 180 })
  },
  login(e) {
    return this.run(async () => {
      if (f.lan || this.data.readOnly) return
      const account = { username: this.data.user.trim(), password: this.data.password }
      if (!account.username || !account.password) throw Error('请填写账号和密码')
      if (e.currentTarget.dataset.register) await api('register', account)
      const result = await api('auth/login', account)
      u.saveAuth(result.token, result.user)
      this.setData({ password: '', auth: false })
      await this.load()
    })
  },
  pair() {
    return this.run(async () => {
      const code = await new Promise((resolve) =>
        wx.scanCode({
          onlyFromCamera: true,
          success: (r) => resolve(r.result),
          fail: () => resolve(''),
        }),
      )
      if (!code) return
      if (!/^ZX-COMMENT:[0-9a-f]{48}$/.test(code)) throw Error('请扫管理后台生成的试评码')
      await f.pair(code.slice('ZX-COMMENT:'.length))
      this.setData({ auth: false })
      await this.load()
    })
  },
  logout() {
    return this.run(async () => {
      try {
        if (f.lan) await f.request('/leave', {})
        else await api('auth/logout', {})
      } finally {
        f.reset()
        this.setData({
          ...blank(),
          editing: false,
          replyId: 0,
          replyText: '',
          password: '',
          user: '',
          rows: [],
          mine: null,
        })
        await this.load()
      }
    })
  },
  draft() {
    const { ratings, body } = this.data
    if (!ratings.some(Boolean) && !body.trim()) return warn('请先填写评价')
    try {
      wx.setStorageSync(this.key, { ratings, body })
      this.setData({ draft: true })
      warn('文字和星级已存到本机')
    } catch {
      warn('保存失败，请检查存储空间')
    }
  },
  clearDraft() {
    wx.removeStorageSync(this.key)
    this.setData({ draft: false, ratings: [0, 0, 0, 0], body: '' })
  },
  photo() {
    return this.run(async () => {
      if (this.data.viewer !== 'visitor' || this.data.photos.length >= 3) return
      const result = await f.upload()
      if (result.cancelled) return
      if (result.error) {
        if (result.statusCode === 401) {
          f.reset()
          await this.load()
        }
        throw Error(result.error)
      }
      this.setData({ photos: [...this.data.photos, { key: result.url, src: result.local }] })
    })
  },
  removePhoto(e) {
    return this.run(async () => {
      const photos = this.data.photos.slice(),
        [item] = photos.splice(Number(e.currentTarget.dataset.index), 1)
      if (!item) return
      this.setData({ photos })
      await f.request('/discard', { key: item.key })
    })
  },
  preview(e) {
    const { src, urls } = e.currentTarget.dataset
    wx.previewImage({ current: src, urls: urls || this.data.photos.map((x) => x.src) })
  },
  submit() {
    return this.run(async () => {
      const { ratings, body, photos } = this.data
      if (!ratings.every((v) => v >= 1 && v <= 5)) throw Error('请完成四项评分')
      if (!body.trim()) throw Error('请写下消费体验')
      await f.request('', {
        shop: this.id,
        scores: ratings,
        body: body.trim(),
        images: photos.map((p) => p.key),
      })
      wx.removeStorageSync(this.key)
      this.setData({ ...blank(), editing: false, draft: false })
      await this.load()
      warn('已提交，审核后展示')
    })
  },
  like(e) {
    const { id } = e.currentTarget.dataset
    return this.run(async () => {
      const row = this.data.rows.find((r) => r.id === id)
      if (!row) return
      const result = await f.request('/' + id + '/like', { liked: !row.liked })
      this.setData({ rows: this.data.rows.map((r) => (r.id === id ? { ...r, ...result } : r)) })
    })
  },
  report(e) {
    const id = e.currentTarget.dataset.id
    wx.showActionSheet({
      itemList: f.reasons,
      success: ({ tapIndex }) =>
        this.run(async () => {
          await f.request('/' + id + '/report', { reason: f.reasons[tapIndex] })
          this.setData({
            rows: this.data.rows.map((r) =>
              r.id === id
                ? { ...r, reported: true }
                : r.reply?.id === id
                  ? { ...r, reply: { ...r.reply, reported: true } }
                  : r,
            ),
          })
          warn('已提交管理员处理')
        }),
    })
  },
  withdraw(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '确定删除？',
      content: '删除后内容将不再展示，且无法恢复。',
      confirmText: '删除',
      success: (r) => {
        if (r.confirm)
          this.run(async () => {
            await f.request('/' + id + '/withdraw', {})
            await this.load()
            warn('已删除')
          })
      },
    })
  },
  reply(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ replyId: this.data.replyId === id ? 0 : id, replyText: '' })
  },
  submitReply() {
    return this.run(async () => {
      if (!this.data.replyText.trim()) throw Error('请填写回复')
      await f.request('/' + this.data.replyId + '/reply', { body: this.data.replyText.trim() })
      this.setData({ replyId: 0, replyText: '' })
      await this.load()
      warn('回复已提交审核')
    })
  },
})
