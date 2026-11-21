// 서버 설정: 환경변수(.env)와 게임 상수를 한 곳에서 관리
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env 없음 */ }

module.exports = {
  ROOT,
  PORT: Number(process.env.PORT) || 3000,
  DB_PATH: process.env.DB_PATH || path.join(ROOT, 'data', 'game.db'),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('hex'),
  ADMIN_PASSWORD_FROM_ENV: Boolean(process.env.ADMIN_PASSWORD),

  GAME: {
    MAX_PLAYERS: 6,
    CHOOSE_TIME: 15,        // 단어 선택 시간(초)
    ROUND_END_DELAY: 5,     // 턴 결과 표시 시간(초)
    DRAW_TIMES: [30, 60, 80, 100],
    ROUNDS: { min: 1, max: 5, default: 2 },
    DEFAULT_DRAW_TIME: 80,
    MAX_OPS: 20000,         // 한 턴에 저장할 최대 그리기 명령 수
    CHAT_INTERVAL: 300,     // 채팅 도배 방지 간격(ms)
    REACT_INTERVAL: 250,    // 리액션 도배 방지 간격(ms)
    REACTIONS: ['😂', '👍', '🔥', '😮', '❤️', '🤔'],
    SHAPES: ['line', 'rect', 'circle', 'frect', 'fcircle'],
    XP_RANK_BONUS: [100, 50, 25],
  },

  AUTH: {
    SESSION_DAYS: 30,
    RATE_LIMIT: { windowMs: 60_000, max: 20 },
  },
};
