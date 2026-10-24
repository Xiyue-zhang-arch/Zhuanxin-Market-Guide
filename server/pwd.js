'use strict';
/* 口令派生：scrypt 加盐，源码与数据库均不出现明文 */
const crypto = require('crypto');

const KEYLEN = 64;

function makeSalt() {
  return crypto.randomBytes(16).toString('hex');
}

function derive(password, salt) {
  return crypto.scryptSync(String(password), salt, KEYLEN).toString('hex');
}

function hashNew(password) {
  const salt = makeSalt();
  return { salt, hash: derive(password, salt) };
}

function verify(password, salt, hash) {
  if (!salt || !hash) return false;
  const got = Buffer.from(derive(password, salt), 'hex');
  const want = Buffer.from(hash, 'hex');
  if (got.length !== want.length) return false;
  return crypto.timingSafeEqual(got, want);
}

module.exports = { hashNew, verify, makeSalt, derive };
