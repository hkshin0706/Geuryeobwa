// MySQL 드라이버 (배포용: Amazon RDS for MySQL)
// index.js 가 쓰는 함수 이름/반환 형태는 sqlite.js 와 똑같이 맞춤
const mysql = require('mysql2/promise');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    public_id   VARCHAR(32)  NOT NULL UNIQUE,
    username    VARCHAR(32)  NOT NULL UNIQUE,
    pass_hash   VARCHAR(128) NOT NULL,
    salt        VARCHAR(64)  NOT NULL,
    nickname    VARCHAR(64)  NOT NULL,
    xp          INT NOT NULL DEFAULT 0,
    games       INT NOT NULL DEFAULT 0,
    wins        INT NOT NULL DEFAULT 0,
    total_score INT NOT NULL DEFAULT 0,
    created_at  BIGINT NOT NULL
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token      CHAR(64) PRIMARY KEY,
    user_id    INT NOT NULL,
    expires_at BIGINT NOT NULL,
    INDEX idx_sessions_user (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS games (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    room_code    VARCHAR(8) NOT NULL,
    player_count INT NOT NULL,
    rounds       INT NOT NULL,
    winner       VARCHAR(64),
    played_at    BIGINT NOT NULL,
    INDEX idx_games_played (played_at)
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS drawings (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    word       VARCHAR(64) NOT NULL,
    ai_used    TINYINT NOT NULL DEFAULT 0,
    ai_prompt  VARCHAR(255),
    guessed    INT NOT NULL DEFAULT 0,
    guessers   INT NOT NULL DEFAULT 0,
    file_key   VARCHAR(255) NOT NULL,
    sketch_key VARCHAR(255),
    created_at BIGINT NOT NULL,
    INDEX idx_drawings_user (user_id, id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
    day     CHAR(10) PRIMARY KEY,
    \`count\` INT NOT NULL DEFAULT 0
  ) DEFAULT CHARSET = utf8mb4`,
];

module.exports = function createMysql({ host, port, user, password, database, ssl }) {
  const pool = mysql.createPool({
    host, port, user, password, database,
    charset: 'utf8mb4',
    connectionLimit: 5,
    ssl: ssl ? { rejectUnauthorized: false } : undefined, // RDS 는 같은 VPC 안이라 기본은 평문, DB_SSL=true 면 TLS
  });
  const rows = async (sql, params = []) => (await pool.execute(sql, params))[0];
  const one = async (sql, params) => (await rows(sql, params))[0] || null;
  const n = async (sql, params) => Number((await one(sql, params)).n);

  return {
    name: `MySQL (${host}/${database})`,
    async init() {
      for (const sql of SCHEMA) await pool.query(sql);
    },
    async insertUser(u) {
      const [res] = await pool.execute(
        'INSERT INTO users (public_id, username, pass_hash, salt, nickname, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [u.publicId, u.username, u.hash, u.salt, u.nickname, u.createdAt],
      );
      return res.insertId;
    },
    userByName: (name) => one('SELECT * FROM users WHERE username = ?', [name]),
    userById: (id) => one('SELECT * FROM users WHERE id = ?', [id]),
    userByToken: (token, now) => one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?', [token, now]),
    insertSession: (token, userId, expiresAt) => rows('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', [token, userId, expiresAt]),
    deleteSession: (token) => rows('DELETE FROM sessions WHERE token = ?', [token]),
    purgeSessions: (now) => rows('DELETE FROM sessions WHERE expires_at <= ?', [now]),
    setNickname: (id, nickname) => rows('UPDATE users SET nickname = ? WHERE id = ?', [nickname, id]),
    addResult: (id, xp, win, score) => rows('UPDATE users SET xp = xp + ?, games = games + 1, wins = wins + ?, total_score = total_score + ? WHERE id = ?', [xp, win, score, id]),
    // LIMIT 은 정수 리터럴로 (mysql2 execute 의 LIMIT ? 호환 문제 회피)
    leaderboard: (lim) => rows(`SELECT nickname, xp, games, wins FROM users ORDER BY xp DESC, wins DESC LIMIT ${Math.trunc(lim)}`),
    insertGame: (g) => rows('INSERT INTO games (room_code, player_count, rounds, winner, played_at) VALUES (?, ?, ?, ?, ?)', [g.code, g.count, g.rounds, g.winner, g.playedAt]),
    async counts(since) {
      return {
        users: await n('SELECT COUNT(*) AS n FROM users'),
        games: await n('SELECT COUNT(*) AS n FROM games'),
        gamesToday: await n('SELECT COUNT(*) AS n FROM games WHERE played_at >= ?', [since]),
        drawings: await n('SELECT COUNT(*) AS n FROM drawings'),
      };
    },
    recentGames: (lim) => rows(`SELECT room_code, player_count, rounds, winner, played_at FROM games ORDER BY id DESC LIMIT ${Math.trunc(lim)}`),
    insertDrawing: (d) => rows(
      'INSERT INTO drawings (user_id, word, ai_used, ai_prompt, guessed, guessers, file_key, sketch_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [d.userId, d.word, d.aiUsed, d.aiPrompt, d.guessed, d.guessers, d.fileKey, d.sketchKey, d.createdAt],
    ),
    userDrawings: (userId, lim) => rows(`SELECT id, word, ai_used, ai_prompt, guessed, guessers, file_key, sketch_key, created_at FROM drawings WHERE user_id = ? ORDER BY id DESC LIMIT ${Math.trunc(lim)}`, [userId]),
    drawingKeys: (userId) => rows('SELECT id, file_key, sketch_key FROM drawings WHERE user_id = ? ORDER BY id DESC', [userId]),
    deleteDrawing: (id) => rows('DELETE FROM drawings WHERE id = ?', [id]),
    async aiUsage(day) {
      return (await one('SELECT `count` FROM ai_usage WHERE day = ?', [day]))?.count ?? 0;
    },
    aiUsageAdd: (day, delta) => rows(
      'INSERT INTO ai_usage (day, `count`) VALUES (?, GREATEST(0, ?)) ON DUPLICATE KEY UPDATE `count` = GREATEST(0, `count` + ?)',
      [day, delta, delta],
    ),
  };
};
