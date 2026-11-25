// SQLite 데이터베이스 (Node.js 내장 node:sqlite 사용 → 별도 설치 불필요)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const { DB_PATH, AUTH } = require('./config');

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
  -- 계정별 최근 그림 (파일 자체는 S3, 여기엔 위치와 정보만)
  CREATE TABLE IF NOT EXISTS drawings (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    word       TEXT NOT NULL,
    ai_used    INTEGER NOT NULL DEFAULT 0,
    file_key   TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_drawings_user ON drawings(user_id, id);
  -- AI 이미지 생성 횟수 (하루 한도, 서버를 재시작해도 유지)
  CREATE TABLE IF NOT EXISTS ai_usage (
    day   TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  );
`);
// 컬럼 추가 마이그레이션 (이미 만들어진 DB 에도 적용)
const drawingCols = db.prepare('PRAGMA table_info(drawings)').all().map((c) => c.name);
if (!drawingCols.includes('guessed')) db.exec('ALTER TABLE drawings ADD COLUMN guessed INTEGER NOT NULL DEFAULT 0');
if (!drawingCols.includes('guessers')) db.exec('ALTER TABLE drawings ADD COLUMN guessers INTEGER NOT NULL DEFAULT 0');
if (!drawingCols.includes('ai_prompt')) db.exec('ALTER TABLE drawings ADD COLUMN ai_prompt TEXT');
if (!drawingCols.includes('sketch_key')) db.exec('ALTER TABLE drawings ADD COLUMN sketch_key TEXT'); // AI 보충 전 원본

const { SESSION_DAYS } = AUTH;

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
  insertDrawing: db.prepare('INSERT INTO drawings (user_id, word, ai_used, ai_prompt, guessed, guessers, file_key, sketch_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
  userDrawings: db.prepare('SELECT id, word, ai_used, ai_prompt, guessed, guessers, file_key, sketch_key, created_at FROM drawings WHERE user_id = ? ORDER BY id DESC LIMIT ?'),
  oldDrawings: db.prepare('SELECT id, file_key, sketch_key FROM drawings WHERE user_id = ? ORDER BY id DESC LIMIT -1 OFFSET ?'),
  deleteDrawing: db.prepare('DELETE FROM drawings WHERE id = ?'),
  countDrawings: db.prepare('SELECT COUNT(*) AS n FROM drawings'),
  aiUsage: db.prepare('SELECT count FROM ai_usage WHERE day = ?'),
  aiUsageAdd: db.prepare('INSERT INTO ai_usage (day, count) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET count = MAX(0, count + excluded.count)'),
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

  // ---------- AI 사용량 (day: 'YYYY-MM-DD') ----------
  aiUsage: (day) => q.aiUsage.get(day)?.count ?? 0,
  aiUsageAdd: (day, delta) => q.aiUsageAdd.run(day, delta),

  // ---------- 그림 ----------
  /** info: { word, aiUsed, aiPrompt(AI 에 쓴 설명), guessed(맞힌 사람 수), guessers(맞힐 수 있던 사람 수) } */
  addDrawing: (userId, info, fileKey, sketchKey = null) => q.insertDrawing.run(
    userId, info.word, info.aiUsed ? 1 : 0, info.aiPrompt || null, info.guessed || 0, info.guessers || 0, fileKey, sketchKey, Date.now(),
  ),
  userDrawings: (userId, n) => q.userDrawings.all(userId, n),
  /** 최근 keep 장을 넘는 오래된 그림 목록 (파일 삭제 후 deleteDrawing) */
  oldDrawings: (userId, keep) => q.oldDrawings.all(userId, keep),
  deleteDrawing: (id) => q.deleteDrawing.run(id),
  stats() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return {
      users: q.countUsers.get().n,
      games: q.countGames.get().n,
      gamesToday: q.countGamesSince.get(today.getTime()).n,
      drawings: q.countDrawings.get().n,
      recentGames: q.recentGames.all(10),
    };
  },
};
