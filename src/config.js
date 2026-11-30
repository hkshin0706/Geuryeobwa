// 서버 설정: 환경변수(.env)와 게임 상수를 한 곳에서 관리
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env 없음 */ }

module.exports = {
  ROOT,
  PORT: Number(process.env.PORT) || 3000,
  DB_PATH: process.env.DB_PATH || path.join(ROOT, 'data', 'game.db'),
  // DB_HOST 가 있으면 MySQL(Amazon RDS) 사용, 없으면 위 SQLite 파일
  DB: {
    HOST: process.env.DB_HOST || '',
    PORT: Number(process.env.DB_PORT) || 3306,
    USER: process.env.DB_USER || 'admin',
    PASSWORD: process.env.DB_PASSWORD || '',
    SECRET_ARN: process.env.DB_SECRET_ARN || '', // 비밀번호 대신 RDS 관리 암호(Secrets Manager) ARN
    NAME: process.env.DB_NAME || 'geuryeobwa',
    SSL: process.env.DB_SSL === 'true',
  },
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('hex'),
  ADMIN_PASSWORD_FROM_ENV: Boolean(process.env.ADMIN_PASSWORD),

  GAME: {
    MAX_PLAYERS: 6,
    CHOOSE_TIME: 15,        // 단어 선택 시간(초)
    ROUND_END_DELAY: 5,     // 턴 결과 표시 시간(초)
    DRAW_TIME: { min: 30, max: 180, step: 10, default: 120 }, // 제한시간(초), 슬라이더로 선택
    ROUNDS: { min: 1, max: 5, default: 2 },
    MAX_OPS: 20000,         // 한 턴에 저장할 최대 그리기 명령 수
    CHAT_INTERVAL: 300,     // 채팅 도배 방지 간격(ms)
    REACT_INTERVAL: 250,    // 리액션 도배 방지 간격(ms)
    REACTIONS: ['😂', '👍', '🔥', '😮', '❤️', '🤔'],
    SHAPES: ['line', 'rect', 'circle', 'frect', 'fcircle'],
    XP_RANK_BONUS: [100, 50, 25],
    DRAWER_BONUS: 25,       // 누군가 맞힐 때마다 출제자 점수
    DRAWER_BONUS_AI: 10,    // ✨ AI 보충을 쓴 턴의 출제자 점수 (턴당 1회만 사용 가능)
  },

  AUTH: {
    SESSION_DAYS: 30,
    RATE_LIMIT: { windowMs: 60_000, max: 20 },
  },

  // 계정별 최근 그림 저장소. S3_BUCKET 이 있으면 Amazon S3 (비공개 버킷 + 임시 주소),
  // 없으면 로컬 개발용으로 data/drawings 폴더에 저장
  STORAGE: {
    BUCKET: process.env.S3_BUCKET || '',
    REGION: process.env.S3_REGION || 'ap-northeast-2',
    KEEP_PER_USER: 10,      // 계정당 최근 그림 수
    MAX_BYTES: 400_000,     // 그림 1장 최대 크기 (JPEG)
    URL_TTL: 600,           // 보기용 임시 주소 유효 시간(초)
  },

  // AI 그리기 (AWS Bedrock). 자격 증명: 로컬은 .env 의 AWS 키, EC2 는 IAM 역할
  // 이미지 모델(Nova Canvas, Stability)이 모두 EOL/Legacy 라서 기본은 'svg' 모드:
  //   텍스트 모델이 SVG 벡터 그림을 직접 그림. 'image' 모드는 이미지 모델이 다시 열리면 사용
  AI: {
    MODE: process.env.AI_DRAW_MODE || 'svg',
    // 그림: Nova 2 Lite (모델 비교 결과 SVG 품질 최고, 4~5초) / 심판: Nova Micro (빠르고 저렴)
    SVG_MODEL: process.env.BEDROCK_SVG_MODEL || 'us.amazon.nova-2-lite-v1:0',
    // us-east-1 은 호출마다 약 3초, us-west-2 는 1~2초 (2026-11-25 측정)
    TEXT_REGION: process.env.BEDROCK_TEXT_REGION || 'us-west-2',
    TEXT_MODEL: process.env.BEDROCK_TEXT_MODEL || 'us.amazon.nova-micro-v1:0',
    IMAGE_REGION: process.env.BEDROCK_IMAGE_REGION || 'us-west-2',
    IMAGE_MODEL: process.env.BEDROCK_IMAGE_MODEL || 'stability.stable-image-core-v1:1',
    IMAGE_SIZE: 512,
    // ✨ AI로 보충하기: 캔버스 스케치 + 설명 → 완성 그림 (Stability Control Sketch, 장당 $0.07)
    SKETCH_MODEL: process.env.BEDROCK_SKETCH_MODEL || 'us.stability.stable-image-control-sketch-v1:0',
    SKETCH_MAX_BYTES: 1_000_000, // 업로드 스케치 PNG 최대 크기
    // AI 생성 대기: 처음 40초는 턴 타이머를 멈추고, 넘으면 타이머만 다시 흐름 (그림은 오면 적용)
    SKETCH_PAUSE_MAX_MS: Number(process.env.AI_SKETCH_PAUSE_MAX_MS) || 40_000,
    SKETCH_ABORT_MS: Number(process.env.AI_SKETCH_ABORT_MS) || 90_000, // 이때까지 안 오면 요청 자체를 중단
    DAILY_IMAGE_LIMIT: Number(process.env.AI_DAILY_IMAGE_LIMIT) || 5, // 비용 보호: 하루 최대 생성 수 (장당 $0.07)
    RATE_LIMIT: { windowMs: 60_000, max: 6 },                          // IP당 1분 6회
  },
};
