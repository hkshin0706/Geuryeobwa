// AI 그리기 API: POST /api/ai/draw  (테스트 페이지 /lab/ai-draw.html 에서 사용)
const express = require('express');
const { AI } = require('../config');
const { clean, pngBase64 } = require('../utils');
const rateLimit = require('../middleware/rateLimit');
const bedrock = require('../services/bedrock');
const quota = require('../services/aiQuota');

const router = express.Router();
const takeQuota = quota.take;
const remaining = quota.remaining;
const ah = require('../middleware/asyncHandler');

router.get('/status', ah(async (req, res) => res.json({
  mode: AI.MODE,
  region: AI.MODE === 'image' ? AI.IMAGE_REGION : AI.TEXT_REGION,
  imageModel: AI.MODE === 'image' ? AI.IMAGE_MODEL : `${AI.SVG_MODEL} (SVG)`,
  textModel: AI.TEXT_MODEL,
  styles: bedrock.STYLES, remainingToday: await remaining(), dailyLimit: AI.DAILY_IMAGE_LIMIT,
})));

router.post('/draw', rateLimit(AI.RATE_LIMIT), async (req, res) => {
  const prompt = clean(req.body?.prompt, 300);
  const answer = clean(req.body?.answer, 12);
  const style = bedrock.STYLES.includes(req.body?.style) ? req.body.style : 'illust';
  const refine = req.body?.refine !== false;
  if (!prompt) return res.status(400).json({ error: '그림 설명을 입력하세요.' });

  const started = Date.now();
  try {
    // 1) 번역 + 정답 노출 판정 (노출이면 이미지 생성 없이 반려 → 비용 절약)
    let english = prompt, leak = false, reason = '';
    if (refine) ({ english, leak, reason } = await bedrock.refinePrompt(prompt, answer));
    else if (answer && prompt.replace(/\s/g, '').includes(answer.replace(/\s/g, ''))) {
      leak = true; reason = '설명에 정답 단어가 그대로 들어 있어요.';
    }
    const refineMs = Date.now() - started;
    if (leak) return res.status(422).json({ error: `🚫 반려: ${reason}`, english, leak, reason, refineMs });

    // 2) 이미지 생성
    if (!(await takeQuota())) return res.status(429).json({ error: `오늘 생성 한도(${AI.DAILY_IMAGE_LIMIT}장)를 다 썼어요.` });
    const image = await bedrock.draw(english, style);
    res.json({ image, english, leak: false, refineMs, totalMs: Date.now() - started, remainingToday: await remaining() });
  } catch (e) {
    console.error('[ai]', e.name, e.message);
    res.status(502).json({ error: bedrock.friendlyError(e) });
  }
});

// ✨ AI로 보충하기: 캔버스 PNG + 설명 → 완성 그림
router.post('/sketch', rateLimit(AI.RATE_LIMIT), async (req, res) => {
  const prompt = clean(req.body?.prompt, 200);
  const answer = clean(req.body?.answer, 12);
  const style = bedrock.SKETCH_STYLES.includes(req.body?.style) ? req.body.style : 'illust';
  const strength = Number(req.body?.strength);
  const png = pngBase64(req.body?.image, AI.SKETCH_MAX_BYTES);
  if (!png) return res.status(400).json({ error: '캔버스 이미지가 없거나 너무 커요.' });
  if (!prompt) return res.status(400).json({ error: '무엇을 그렸는지 짧게 설명해 주세요.' });

  const started = Date.now();
  let quotaTaken = false;
  try {
    // 정답 노출 검사 + 영어 변환을 먼저 → 반려면 이미지 비용 없음
    // 번역은 정답을 모르는 AI 가 따로 함 (정답이 그림 프롬프트에 섞이지 않게)
    const { english, leak, reason } = await bedrock.translateAndCheck(prompt, answer);
    if (leak) return res.status(422).json({ error: `🚫 반려: ${reason}`, english });
    if (!(await takeQuota())) return res.status(429).json({ error: `오늘 생성 한도(${AI.DAILY_IMAGE_LIMIT}장)를 다 썼어요.` });
    quotaTaken = true;
    const refineMs = Date.now() - started;
    const image = await bedrock.sketchToImage(png, english, style, Number.isFinite(strength) ? strength : 0.7);
    res.json({ image, english, refineMs, totalMs: Date.now() - started, remainingToday: await remaining() });
  } catch (e) {
    if (quotaTaken) await quota.refund(); // 실패한 요청은 과금되지 않으므로 한도 반환
    console.error('[ai/sketch]', e.name, e.message);
    res.status(502).json({ error: bedrock.friendlyError(e) });
  }
});

module.exports = router;
