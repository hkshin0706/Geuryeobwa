// SQLite 드라이버 (로컬 개발용, Node.js 내장 node:sqlite → 별도 설치 불필요)
// index.js 가 쓰는 함수 이름/반환 형태는 mysql.js 와 똑같이 맞춤
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

module.exports = function createSqlite({ file, newPublicId }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);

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
    CREATE TABLE IF NOT EXISTS drawings (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      word       TEXT NOT NULL,
      ai_used    INTEGER NOT NULL DEFAULT 0,
      file_key   TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_drawings_user ON drawings(user_id, id);
    CREATE TABLE IF NOT EXISTS ai_usage (
      day   TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0
    );
  `);

  // 컬럼 추가 마이그레이션 (예전에 만들어진 DB 파일에도 적용)
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const drawingCols = cols('drawings');
  if (!drawingCols.includes('guessed')) db.exec('ALTER TABLE drawings ADD COLUMN guessed INTEGER NOT NULL DEFAULT 0');
  if (!drawingCols.includes('guessers')) db.exec('ALTER TABLE drawings ADD COLUMN guessers INTEGER NOT NULL DEFAULT 0');
  if (!drawingCols.includes('ai_prompt')) db.exec('ALTER TABLE drawings ADD COLUMN ai_prompt TEXT');
  if (!drawingCols.includes('sketch_key')) db.exec('ALTER TABLE drawings ADD COLUMN sketch_key TEXT');
  if (!cols('users').includes('public_id')) db.exec('ALTER TABLE users ADD COLUMN public_id TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_public_id ON users(public_id)');
  for (const { id } of db.prepare('SELECT id FROM users WHERE public_id IS NULL').all()) {
    db.prepare('UPDATE users SET public_id = ? WHERE id = ?').run(newPublicId(), id);
  }

  const q = {
    insertUser: db.prepare('INSERT INTO users (public_id, username, pass_hash, salt, nickname, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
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
    count: (table, where = '') => db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`),
    recentGames: db.prepare('SELECT room_code, player_count, rounds, winner, played_at FROM games ORDER BY id DESC LIMIT ?'),
    insertDrawing: db.prepare('INSERT INTO drawings (user_id, word, ai_used, ai_prompt, guessed, guessers, file_key, sketch_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    userDrawings: db.prepare('SELECT id, word, ai_used, ai_prompt, guessed, guessers, file_key, sketch_key, created_at FROM drawings WHERE user_id = ? ORDER BY id DESC LIMIT ?'),
    drawingKeys: db.prepare('SELECT id, file_key, sketch_key FROM drawings WHERE user_id = ? ORDER BY id DESC'),
    deleteDrawing: db.prepare('DELETE FROM drawings WHERE id = ?'),
    aiUsage: db.prepare('SELECT count FROM ai_usage WHERE day = ?'),
    aiUsageAdd: db.prepare('INSERT INTO ai_usage (day, count) VALUES (?, MAX(0, ?)) ON CONFLICT(day) DO UPDATE SET count = MAX(0, count + ?)'),
  };
  const countUsers = q.count('users');
  const countGames = q.count('games');
  const countGamesSince = q.count('games', 'WHERE played_at >= ?');
  const countDrawings = q.count('drawings');

  return {
    name: `SQLite (${file})`,
    insertUser: (u) => Number(q.insertUser.run(u.publicId, u.username, u.hash, u.salt, u.nickname, u.createdAt).lastInsertRowid),
    userByName: (name) => q.userByName.get(name) || null,
    userById: (id) => q.userById.get(id) || null,
    userByToken: (token, now) => q.sessionUser.get(token, now) || null,
    insertSession: (token, userId, expiresAt) => { q.insertSession.run(token, userId, expiresAt); },
    deleteSession: (token) => { q.deleteSession.run(token); },
    purgeSessions: (now) => { q.purgeSessions.run(now); },
    setNickname: (id, nickname) => { q.setNickname.run(nickname, id); },
    addResult: (id, xp, win, score) => { q.addResult.run(xp, win, score, id); },
    leaderboard: (n) => q.leaderboard.all(n),
    insertGame: (g) => { q.insertGame.run(g.code, g.count, g.rounds, g.winner, g.playedAt); },
    counts: (since) => ({
      users: countUsers.get().n,
      games: countGames.get().n,
      gamesToday: countGamesSince.get(since).n,
      drawings: countDrawings.get().n,
    }),
    recentGames: (n) => q.recentGames.all(n),
    insertDrawing: (d) => { q.insertDrawing.run(d.userId, d.word, d.aiUsed, d.aiPrompt, d.guessed, d.guessers, d.fileKey, d.sketchKey, d.createdAt); },
    userDrawings: (userId, n) => q.userDrawings.all(userId, n),
    drawingKeys: (userId) => q.drawingKeys.all(userId),
    deleteDrawing: (id) => { q.deleteDrawing.run(id); },
    aiUsage: (day) => q.aiUsage.get(day)?.count ?? 0,
    aiUsageAdd: (day, delta) => { q.aiUsageAdd.run(day, delta, delta); },
  };
};
