'use strict';
/* 登录 / 登出 / 会话 */
const express = require('express');
const { login, logout, sessionOf, readToken, userView } = require('../auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { username, password, remember } = req.body || {};
  const r = login(username, password, !!remember,
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip,
    req.headers['user-agent'] || '');
  if (!r.ok) return res.status(r.code || 400).json({ ok: false, error: r.error });
  res.json({ ok: true, token: r.token, user: r.user });
});

router.post('/logout', (req, res) => {
  logout(readToken(req), req.ip);
  res.json({ ok: true });
});

router.get('/session', (req, res) => {
  const u = sessionOf(readToken(req));
  if (!u) return res.status(401).json({ ok: false, error: '未登录或会话已过期' });
  res.json({ ok: true, user: userView(u) });
});

module.exports = router;
