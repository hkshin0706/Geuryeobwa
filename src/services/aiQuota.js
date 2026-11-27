// AI 이미지 생성 하루 한도 (비용 보호). 서버 전체(모든 계정 합산) 기준, DB 에 저장해 재시작해도 유지
const db = require('../db');
const { AI } = require('../config');

/** 오늘 날짜 (서버 로컬 시간) */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** 한 장 사용 (한도 초과면 false) */
async function take() {
  const day = today();
  if (await db.aiUsage(day) >= AI.DAILY_IMAGE_LIMIT) return false;
  await db.aiUsageAdd(day, 1);
  return true;
}

/** 확실히 과금되지 않은 실패는 되돌림 */
async function refund() {
  await db.aiUsageAdd(today(), -1).catch((e) => console.error('[db] AI 한도 반환 실패', e.message));
}

const remaining = async () => Math.max(0, AI.DAILY_IMAGE_LIMIT - await db.aiUsage(today()));

module.exports = { take, refund, remaining };
