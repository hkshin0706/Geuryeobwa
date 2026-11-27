// 인증 미들웨어: 유저 토큰(Bearer) / 관리자(Basic)
const crypto = require('crypto');
const db = require('../db');
const { ADMIN_PASSWORD } = require('../config');

// 로그인 토큰: X-Session-Token 우선 (CloudFront 설정에 따라 Authorization 헤더가 원본 서버로 안 넘어올 수 있음)
const bearerToken = (req) => req.headers['x-session-token'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');

/** 로그인 필수: req.user 설정 */
async function requireUser(req, res, next) {
  try {
    const user = await db.userByToken(bearerToken(req));
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });
    req.user = user;
    next();
  } catch (e) { next(e); }
}

/** 관리자 페이지용 HTTP Basic 인증 (아이디 admin) */
function requireAdmin(req, res, next) {
  const [type, value] = (req.headers.authorization || '').split(' ');
  if (type === 'Basic' && value) {
    const [user, pass = ''] = Buffer.from(value, 'base64').toString().split(':');
    const a = Buffer.from(pass), b = Buffer.from(ADMIN_PASSWORD);
    if (user === 'admin' && a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  }
  res.set('WWW-Authenticate', 'Basic realm="admin"').status(401).send('관리자 인증이 필요합니다.');
}

module.exports = { bearerToken, requireUser, requireAdmin };
