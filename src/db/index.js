// 데이터베이스: 계정·세션·전적·그림 기록·AI 사용량
// .env 에 DB_HOST 가 있으면 MySQL(Amazon RDS), 없으면 SQLite 파일(data/game.db) 사용
// 모든 함수는 async (드라이버가 달라도 쓰는 쪽 코드는 같음)
const crypto = require('crypto');
const { DB_PATH, AUTH, DB } = require('../config');

// 외부에 보여주는 계정 ID: 순번(1, 2, 3…) 대신 추측할 수 없는 16자 랜덤 문자열
// (DB 내부 연결은 숫자 id, 브라우저·S3 경로에는 public_id 만 노출)
const newPublicId = () => crypto.randomBytes(12).toString('base64url');

// SQLite 는 바로 생성, MySQL(RDS) 은 init() 에서 (비밀번호를 Secrets Manager 에서 가져와야 할 수 있어서)
let driver = DB.HOST ? null : require('./sqlite')({ file: DB_PATH, newPublicId });

/** RDS 가 관리하는 마스터 암호를 Secrets Manager 에서 읽기 (EC2 IAM 역할 권한 사용, 화면·파일에 남기지 않음) */
async function secretPassword(arn) {
  const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
  const region = arn.startsWith('arn:') ? arn.split(':')[3] : (process.env.AWS_REGION || 'ap-northeast-2'); // ARN 또는 비밀 이름
  const res = await new SecretsManagerClient({ region }).send(new GetSecretValueCommand({ SecretId: arn }));
  return JSON.parse(res.SecretString).password;
}

/** 서버 시작 시 한 번: (MySQL 연결 준비) + 테이블 준비 + 만료 세션 정리 */
async function init() {
  if (!driver) {
    const password = DB.PASSWORD || (DB.SECRET_ARN ? await secretPassword(DB.SECRET_ARN) : '');
    driver = require('./mysql')({ host: DB.HOST, port: DB.PORT, user: DB.USER, password, database: DB.NAME, ssl: DB.SSL });
  }
  if (driver.init) await driver.init();
  await driver.purgeSessions(Date.now());
  return driver.name;
}

// ---------- 레벨 ----------
// 레벨 n 에 필요한 누적 XP = 100 * (n-1)^2  → 1:0, 2:100, 3:400, 4:900, 5:1600 ...
const xpForLevel = (lv) => 100 * (lv - 1) ** 2;
const levelFromXp = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
function levelInfo(xp) {
  const level = levelFromXp(xp);
  const cur = xpForLevel(level), next = xpForLevel(level + 1);
  return { level, xp, curLevelXp: cur, nextLevelXp: next, progress: (xp - cur) / (next - cur) };
}

// ---------- 비밀번호 (scrypt + 사용자별 랜덤 솔트) ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { hash: crypto.scryptSync(password, salt, 64).toString('hex'), salt };
}
function verifyPassword(password, salt, expectedHex) {
  const hash = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
}

/** 브라우저에 보내는 계정 정보 (비밀번호·내부 id 제외) */
function publicUser(u) {
  if (!u) return null;
  return { id: u.public_id, username: u.username, nickname: u.nickname, games: u.games, wins: u.wins, totalScore: u.total_score, ...levelInfo(u.xp) };
}

module.exports = {
  init,
  /** 공개해도 되는 DB 종류 (주소·계정 정보 없음) */
  kind: DB.HOST ? 'MySQL (Amazon RDS)' : 'SQLite (로컬 파일)',
  levelInfo,
  levelFromXp,
  publicUser,

  // ---------- 계정 / 세션 ----------
  async createUser(username, password, nickname) {
    if (await driver.userByName(username)) return { error: '이미 사용 중인 아이디입니다.' };
    const { hash, salt } = hashPassword(password);
    try {
      const id = await driver.insertUser({ publicId: newPublicId(), username, hash, salt, nickname, createdAt: Date.now() });
      return { user: await driver.userById(id) };
    } catch (e) {
      if (/unique|duplicate/i.test(e.message)) return { error: '이미 사용 중인 아이디입니다.' }; // 동시에 같은 아이디 가입
      throw e;
    }
  },
  async login(username, password) {
    const u = await driver.userByName(username);
    return u && verifyPassword(password, u.salt, u.pass_hash) ? u : null;
  },
  async createSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    await driver.insertSession(token, userId, Date.now() + AUTH.SESSION_DAYS * 864e5);
    return token;
  },
  async userByToken(token) {
    if (typeof token !== 'string' || token.length !== 64) return null;
    return driver.userByToken(token, Date.now());
  },
  userById: async (id) => driver.userById(id),
  deleteSession: async (token) => driver.deleteSession(String(token || '')),
  setNickname: async (id, nickname) => driver.setNickname(id, nickname),

  // ---------- 전적 ----------
  addResult: async (id, xp, win, score) => driver.addResult(id, xp, win ? 1 : 0, score),
  async leaderboard(n = 10) {
    return (await driver.leaderboard(n)).map((u) => ({ nickname: u.nickname, games: u.games, wins: u.wins, ...levelInfo(u.xp) }));
  },
  recordGame: async (code, count, rounds, winner) => driver.insertGame({ code, count, rounds, winner, playedAt: Date.now() }),
  async stats() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return { ...(await driver.counts(today.getTime())), recentGames: await driver.recentGames(10), engine: driver.name };
  },

  // ---------- AI 사용량 (day: 'YYYY-MM-DD') ----------
  aiUsage: async (day) => Number(await driver.aiUsage(day)),
  aiUsageAdd: async (day, delta) => driver.aiUsageAdd(day, delta),

  // ---------- 그림 ----------
  /** info: { word, aiUsed, aiPrompt(AI 에 쓴 설명), guessed(맞힌 사람 수), guessers(맞힐 수 있던 사람 수) } */
  addDrawing: async (userId, info, fileKey, sketchKey = null) => driver.insertDrawing({
    userId, word: info.word, aiUsed: info.aiUsed ? 1 : 0, aiPrompt: info.aiPrompt || null,
    guessed: info.guessed || 0, guessers: info.guessers || 0, fileKey, sketchKey, createdAt: Date.now(),
  }),
  userDrawings: async (userId, n) => driver.userDrawings(userId, n),
  /** 최근 keep 장을 넘는 오래된 그림 목록 (파일 삭제 후 deleteDrawing) */
  oldDrawings: async (userId, keep) => (await driver.drawingKeys(userId)).slice(keep),
  deleteDrawing: async (id) => driver.deleteDrawing(id),
};
