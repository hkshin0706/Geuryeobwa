// SQLite 데이터베이스 (Node.js 내장 node:sqlite 사용 → 별도 설치 불필요)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'game.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT UNIQUE NOT NULL,
    pass_hash   TEXT NOT NULL,
    salt        TEXT NOT NULL,
    nickname    TEXT NOT NULL,
    xp          INTEGER NOT NULL DEFAULT 0,
    games       INTEGER NOT NULL DEFAULT 0,
    wins        INTEGER NOT NULL DEFAULT 0,
    total_score INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS games (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    room_code    TEXT NOT NULL,
    player_count INTEGER NOT NULL,
    rounds       INTEGER NOT NULL,
    winner       TEXT,
    played_at    INTEGER NOT NULL
  );
`);

const SESSION_DAYS = 30;

// ---------- 레벨 ----------
// 레벨 n 에 필요한 누적 XP = 100 * (n-1)^2  → 1:0, 2:100, 3:400, 4:900, 5:1600 ...
const xpForLevel = (lv) => 100 * (lv - 1) ** 2;
const levelFromXp = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
function levelInfo(xp) {
  const level = levelFromXp(xp);
  const cur = xpForLevel(level), next = xpForLevel(level + 1);
  return { level, xp, curLevelXp: cur, nextLevelXp: next, progress: (xp - cur) / (next - cur) };
}

// ---------- 비밀번호 ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}
function verifyPassword(password, salt, expectedHex) {
  const hash = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
}

// ---------- 쿼리 ----------
const q = {
  insertUser: db.prepare('INSERT INTO users (username, pass_hash, salt, nickname, created_at) VALUES (?, ?, ?, ?, ?)'),
  userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  insertSession: db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'),
  sessionUser: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
  purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
  setNickname: db.prepare('UPDATE users SET nickname = ? WHERE id = ?'),
  addResult: db.prepare('UPDATE users SET xp = xp + ?, games = games + 1, wins = wins + ?, total_score = total_score + ? WHERE id = ?'),
  leaderboard: db.prepare('SELECT nickname, xp, games, wins FROM users ORDER BY xp DESC, wins DESC LIMIT ?'),
  insertGame: db.prepare('INSERT INTO games (room_code, player_count, rounds, winner, played_at) VALUES (?, ?, ?, ?, ?)'),
  countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
  countGames: db.prepare('SELECT COUNT(*) AS n FROM games'),
  countGamesSince: db.prepare('SELECT COUNT(*) AS n FROM games WHERE played_at >= ?'),
  recentGames: db.prepare('SELECT room_code, player_count, rounds, winner, played_at FROM games ORDER BY id DESC LIMIT ?'),
};
q.purgeSessions.run(Date.now());

function publicUser(u) {
  if (!u) return null;
  return { id: u.id, username: u.username, nickname: u.nickname, games: u.games, wins: u.wins, totalScore: u.total_score, ...levelInfo(u.xp) };
}

module.exports = {
  levelInfo,
  levelFromXp,
  publicUser,

  createUser(username, password, nickname) {
    if (q.userByName.get(username)) return { error: '이미 사용 중인 아이디입니다.' };
    const { hash, salt } = hashPassword(password);
    const info = q.insertUser.run(username, hash, salt, nickname, Date.now());
    return { user: q.userById.get(info.lastInsertRowid) };
  },
  login(username, password) {
    const u = q.userByName.get(username);
    if (!u || !verifyPassword(password, u.salt, u.pass_hash)) return null;
    return u;
  },
  createSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    q.insertSession.run(token, userId, Date.now() + SESSION_DAYS * 864e5);
    return token;
  },
  userByToken(token) {
    if (typeof token !== 'string' || token.length !== 64) return null;
    return q.sessionUser.get(token, Date.now()) || null;
  },
  userById: (id) => q.userById.get(id) || null,
  deleteSession: (token) => q.deleteSession.run(String(token || '')),
  setNickname: (id, nickname) => q.setNickname.run(nickname, id),
  addResult: (id, xp, win, score) => q.addResult.run(xp, win ? 1 : 0, score, id),
  leaderboard: (n = 10) => q.leaderboard.all(n).map((u) => ({ nickname: u.nickname, games: u.games, wins: u.wins, ...levelInfo(u.xp) })),
  recordGame: (code, count, rounds, winner) => q.insertGame.run(code, count, rounds, winner, Date.now()),
  stats() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return {
      users: q.countUsers.get().n,
      games: q.countGames.get().n,
      gamesToday: q.countGamesSince.get(today.getTime()).n,
      recentGames: q.recentGames.all(10),
    };
  },
};
