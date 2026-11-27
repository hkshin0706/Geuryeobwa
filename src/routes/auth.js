// 계정 API: /api/signup, /api/login, /api/logout, /api/me, /api/nickname
const express = require('express');
const db = require('../db');
const { AUTH } = require('../config');
const { clean } = require('../utils');
const rateLimit = require('../middleware/rateLimit');
const { bearerToken, requireUser } = require('../middleware/auth');
const ah = require('../middleware/asyncHandler');

const router = express.Router();
const limiter = rateLimit(AUTH.RATE_LIMIT);

const parseCredentials = (body = {}) => ({
  username: String(body.username ?? '').trim().toLowerCase(),
  password: String(body.password ?? ''),
});

router.post('/signup', limiter, ah(async (req, res) => {
  const { username, password } = parseCredentials(req.body);
  const nickname = clean(req.body?.nickname, 12);
  if (!/^[a-z0-9_]{4,16}$/.test(username)) return res.status(400).json({ error: '아이디는 영문 소문자/숫자/_ 4~16자입니다.' });
  if (password.length < 6 || password.length > 64) return res.status(400).json({ error: '비밀번호는 6~64자입니다.' });
  if (!nickname) return res.status(400).json({ error: '닉네임을 입력하세요.' });
  const { user, error } = await db.createUser(username, password, nickname);
  if (error) return res.status(409).json({ error });
  res.json({ token: await db.createSession(user.id), user: db.publicUser(user) });
}));

router.post('/login', limiter, ah(async (req, res) => {
  const { username, password } = parseCredentials(req.body);
  const user = await db.login(username, password);
  if (!user) return res.status(401).json({ error: '아이디 또는 비밀번호가 틀렸습니다.' });
  res.json({ token: await db.createSession(user.id), user: db.publicUser(user) });
}));

router.post('/logout', ah(async (req, res) => {
  await db.deleteSession(bearerToken(req));
  res.json({ ok: true });
}));

router.get('/me', requireUser, (req, res) => res.json({ user: db.publicUser(req.user) }));

router.post('/nickname', requireUser, ah(async (req, res) => {
  const nickname = clean(req.body?.nickname, 12);
  if (!nickname) return res.status(400).json({ error: '닉네임을 입력하세요.' });
  await db.setNickname(req.user.id, nickname);
  res.json({ user: db.publicUser(await db.userById(req.user.id)) });
}));

module.exports = router;
