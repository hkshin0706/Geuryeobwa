// AWS Bedrock 연동: 프롬프트 다듬기(번역 + 정답 노출 판정) / 이미지 생성
const { BedrockRuntimeClient, InvokeModelCommand, ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');
const { AI } = require('../config');
const { sanitizeSvg, toDataUrl } = require('./svg');
const { romanize } = require('./romanize');

// 텍스트(심판)와 이미지 모델이 서로 다른 리전에 있어서 클라이언트를 따로 둠
const textClient = new BedrockRuntimeClient({ region: AI.TEXT_REGION });
const imageClient = new BedrockRuntimeClient({ region: AI.IMAGE_REGION });

// 그림 스타일: 그림 안에 글자가 나오면 정답이 노출되므로 항상 "글자 없음"을 강제
const STYLES = {
  illust: 'simple flat illustration, clean shapes, soft colors, plain white background',
  watercolor: 'watercolor painting, soft edges, paper texture, plain background',
  pixel: 'pixel art, 16-bit retro game style, limited palette, plain background',
  sketch: 'pencil sketch, hand-drawn lines, black and white, plain paper background',
  clay: '3D clay render, cute claymation style, soft studio lighting, plain background',
};
const NEGATIVE = 'text, letters, words, numbers, captions, watermark, signature, logo, writing';

/**
 * 사용자가 쓴 묘사(한국어 가능)를 영어 이미지 프롬프트로 바꾸고,
 * answer 가 주어지면 묘사가 정답을 직접 드러내는지 판정
 * @returns {Promise<{ english: string, leak: boolean, reason: string }>}
 */
// ---------- 정답 노출 검사 공통 ----------
const squash = (s) => String(s).toLowerCase().replace(/[\s\-_'".,!?]/g, '');

/** texts 안에 정답(+로마자 표기 +extraNames)이 그대로 들어 있는지 → 들어 있는 이름 목록 */
function leakHits(texts, answer, extraNames = []) {
  const hay = texts.filter(Boolean).map(squash);
  const names = [answer, answer && romanize(answer), ...extraNames]
    .filter(Boolean).map((n) => String(n).trim())
    .filter((n) => n.split(/\s+/).length <= 2 && squash(n).length >= 2);
  return [...new Set(names.filter((n) => hay.some((h) => h.includes(squash(n)))))];
}
const leakReason = (hits) => `정답을 직접 가리키는 말이 들어 있어요: ${hits.join(', ')}`;

/** AI 없이 바로 하는 1차 검사: 정답 단어 / 로마자 표기 (0ms) */
function quickLeak(description, answer) {
  const hits = leakHits([description], answer);
  return { leak: hits.length > 0, reason: hits.length ? leakReason(hits) : '' };
}

/** 설명 → 짧은 영어 이미지 프롬프트 (번역만, 약 1초) */
async function translate(description) {
  const res = await textClient.send(new ConverseCommand({
    modelId: AI.TEXT_MODEL,
    system: [{ text: 'Translate the user text into a concise, vivid English prompt for an image model (max 40 words). Keep every visual detail, add nothing. Output only the English text.' }],
    messages: [{ role: 'user', content: [{ text: description }] }],
    inferenceConfig: { maxTokens: 120, temperature: 0 },
  }));
  const text = res.output?.message?.content?.map((c) => c.text || '').join('').trim();
  return (text || description).replace(/^["']|["']$/g, '').slice(0, 600);
}

/**
 * 정답 단어의 다른 이름들 (영어명, 로마자, 같은 뜻 별칭). 설명은 보여주지 않음
 * → 예전엔 설명과 같이 물어봐서 AI 가 설명 속 단어("rain")를 정답 이름으로 착각하는 일이 있었음
 * 같은 단어는 다시 묻지 않도록 캐시 (제시어를 고를 때 미리 조회해 둠)
 */
const namesCache = new Map();
function answerNames(answer) {
  if (!answer) return Promise.resolve([]);
  if (!namesCache.has(answer)) {
    const p = textClient.send(new ConverseCommand({
      modelId: AI.TEXT_MODEL,
      system: [{ text: [
        'Given a Korean word, list its names in a JSON array of strings:',
        'the word itself, its English name(s), its Korean romanization, and at most 3 exact synonyms or brand names.',
        'Names only (1-2 words each). No descriptions, colors, shapes, categories, parts or related things.',
        'Example: 펭귄 -> ["펭귄","penguin","pengwin"]. Output only the JSON array.',
      ].join('\n') }],
      messages: [{ role: 'user', content: [{ text: answer }] }],
      inferenceConfig: { maxTokens: 120, temperature: 0 },
    })).then((res) => {
      const text = res.output?.message?.content?.map((c) => c.text || '').join('') || '';
      const arr = JSON.parse(text.match(/\[[\s\S]*\]/)?.[0] || '[]');
      return Array.isArray(arr) ? arr.map(String).slice(0, 8) : [];
    }).catch((e) => {
      namesCache.delete(answer); // 실패는 캐시하지 않음
      console.error('[ai] 정답 이름 조회 실패(1차 검사만 사용)', e.name, e.message);
      return [];
    });
    namesCache.set(answer, p);
    if (namesCache.size > 500) namesCache.delete(namesCache.keys().next().value);
  }
  return namesCache.get(answer);
}

/**
 * 번역 + 2차 정답 검사 (정답 이름은 보통 미리 조회돼 있어서 기다리는 시간은 번역 하나와 같음)
 * 2차: 정답의 다른 이름(영어명, 별칭)이 설명·번역문에 있는지 서버가 직접 확인
 */
async function translateAndCheck(description, answer) {
  const [english, names] = await Promise.all([translate(description), answerNames(answer)]);
  const hits = leakHits([description, english], answer, names);
  return { english, leak: hits.length > 0, reason: hits.length ? leakReason(hits) : '' };
}

// 주의: 이 함수의 english 는 정답을 아는 AI 가 만든 번역이라 정답이 섞일 수 있음
// → 게임(✨ AI 보충)에서는 이름 목록(names)만 쓰고, 그림 프롬프트는 translate() 결과를 씀
async function refinePrompt(description, answer) {
  const system = [
    'You help a drawing-guessing game. Players describe a picture in words; an image model draws it; others guess the secret answer.',
    'Task 1: Rewrite the description as a concise, vivid English prompt for an image model (max 60 words). Keep every visual detail. Never add words that are not implied.',
    answer
      ? [
        `Task 2: The secret answer is "${answer}". List the NAMES of this thing in "answer_names":`,
        '  the word itself, its English name, its Korean romanization, and at most 3 other words that mean exactly the same thing (e.g. brand names).',
        '  Names only (1-2 words each). NEVER include descriptions, colors, shapes, categories or parts (e.g. for 펭귄: ["펭귄","penguin","pengwin"], NOT "black and white bird").',
      ].join('\n')
      : 'Task 2: No secret answer given; "answer_names" must be an empty list.',
    'Reply with ONLY a JSON object: {"english": string, "answer_names": string[]}.',
  ].join('\n');

  const res = await textClient.send(new ConverseCommand({
    modelId: AI.TEXT_MODEL,
    system: [{ text: system }],
    messages: [{ role: 'user', content: [{ text: description }] }],
    inferenceConfig: { maxTokens: 300, temperature: 0 },
  }));
  const text = res.output?.message?.content?.map((c) => c.text || '').join('') || '';
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) throw new Error('프롬프트 변환 결과를 해석하지 못했어요.');
  const out = JSON.parse(json[0]);
  // 판정은 서버가 직접: AI가 알려준 "정답의 이름들"이 설명 안에 그대로 있는지만 검사
  // (AI가 외형 묘사를 노출로 착각해도 반려되지 않음)
  const names = Array.isArray(out.answer_names) ? out.answer_names.map(String) : [];
  const hits = leakHits([description], answer, names);
  return {
    english: String(out.english || description).slice(0, 600),
    leak: hits.length > 0,
    reason: hits.length ? leakReason(hits) : '',
    terms: hits,
    names,
  };
}

// 모델 제공사별 요청/응답 형식
const IMAGE_PROVIDERS = {
  // Stability AI (Stable Image Core / Ultra, SD3.5)
  stability: {
    body: (text, seed) => ({
      prompt: text, negative_prompt: NEGATIVE, mode: 'text-to-image',
      aspect_ratio: '1:1', output_format: 'png', seed,
    }),
    image: (out) => {
      if (out.finish_reasons?.[0]) throw Object.assign(new Error(out.finish_reasons[0]), { name: 'ValidationException' });
      return out.images?.[0];
    },
  },
  // Amazon Titan Image Generator / Nova Canvas
  amazon: {
    body: (text, seed) => ({
      taskType: 'TEXT_IMAGE',
      textToImageParams: { text, negativeText: NEGATIVE },
      imageGenerationConfig: { numberOfImages: 1, width: AI.IMAGE_SIZE, height: AI.IMAGE_SIZE, cfgScale: 7, seed },
    }),
    image: (out) => {
      if (out.error) throw new Error(out.error);
      return out.images?.[0];
    },
  },
};

/**
 * 이미지 생성 (모델 ID 앞부분으로 제공사 형식 선택)
 * @returns {Promise<string>} data URL (image/png)
 */
async function generateImage(prompt, style = 'illust', seed) {
  const provider = IMAGE_PROVIDERS[AI.IMAGE_MODEL.split('.')[0]];
  if (!provider) throw new Error(`지원하지 않는 이미지 모델: ${AI.IMAGE_MODEL}`);
  const text = `${prompt}. Style: ${STYLES[style] || STYLES.illust}.`.slice(0, 1000);
  const s = Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2_000_000_000);

  const res = await imageClient.send(new InvokeModelCommand({
    modelId: AI.IMAGE_MODEL,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify(provider.body(text, s)),
  }));
  const b64 = provider.image(JSON.parse(Buffer.from(res.body).toString('utf8')));
  if (!b64) throw new Error('이미지가 생성되지 않았어요.');
  return `data:image/png;base64,${b64}`;
}

// ---------- SVG 모드: 텍스트 모델이 벡터 그림을 직접 그림 ----------
const SVG_STYLES = {
  illust: 'flat vector illustration: bold solid fill colors, simple rounded shapes, thin dark outlines, a soft colored background shape',
  watercolor: 'watercolor look: soft pastel fills with fill-opacity 0.6-0.8, overlapping blobs, linearGradient/radialGradient washes, no outlines',
  pixel: 'pixel art: build EVERYTHING from small square <rect> blocks on a 32x32 grid (16px each), limited 6-color palette',
  sketch: 'pencil sketch: no fills (fill="none"), dark gray strokes of varying width, a few hatching lines for shading',
  clay: 'cute 3D clay look: chunky rounded shapes, radialGradient highlights for volume, soft drop shadow ellipse under objects',
};

async function drawSvg(prompt, style = 'illust', modelId = AI.SVG_MODEL) {
  const system = [
    'You are an illustrator who draws ONLY with SVG code.',
    `Draw the scene the user describes as a single <svg viewBox="0 0 512 512"> image. Style: ${SVG_STYLES[style] || SVG_STYLES.illust}.`,
    'Rules:',
    '- Make the main subject large, centered and clearly recognizable. Include the key details from the description.',
    '- Use colors (fill/stroke) generously. Gradients via <defs> are allowed.',
    '- Allowed elements: svg, defs, linearGradient, radialGradient, stop, g, path, circle, ellipse, rect, polygon, polyline, line.',
    '- NEVER use <text> or any letters/numbers. No <image>, no scripts, no external links, no CSS <style>.',
    '- Use between 15 and 60 shapes. Keep coordinates inside 0-512.',
    '- Output ONLY the SVG code, nothing before or after.',
  ].join('\n');

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await textClient.send(new ConverseCommand({
      modelId,
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: prompt }] }],
      inferenceConfig: { maxTokens: 4000, temperature: 0.6 },
    }));
    const text = res.output?.message?.content?.map((c) => c.text || '').join('') || '';
    const svg = sanitizeSvg(text);
    if (svg) return toDataUrl(svg);
  }
  throw new Error('AI가 그림을 완성하지 못했어요. 다시 시도해 주세요.');
}

// ---------- ✨ AI로 보충하기: 스케치 + 설명 → 완성 그림 (Stability Control Sketch) ----------
const SKETCH_STYLES = {
  illust: 'colorful flat illustration, clean shapes, soft shading',
  watercolor: 'watercolor painting, soft edges, paper texture',
  pixel: 'pixel art, 16-bit retro game style',
  clay: 'cute 3D clay render, claymation, soft studio lighting',
  photo: 'realistic photo, natural lighting',
};

/**
 * @param {string} pngBase64 흰 배경 캔버스 PNG (data URL 접두사 없이)
 * @param {string} prompt 영어 프롬프트
 * @param {number} strength 0~1, 클수록 스케치 구도를 강하게 따름
 * @returns {Promise<string>} data URL
 */
async function sketchToImage(pngBase64, prompt, style = 'illust', strength = 0.7, { seed, format = 'png', signal } = {}) {
  const res = await imageClient.send(new InvokeModelCommand({
    modelId: AI.SKETCH_MODEL,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      prompt: `${prompt}. ${SKETCH_STYLES[style] || SKETCH_STYLES.illust}.`.slice(0, 1000),
      image: pngBase64,
      control_strength: Math.min(1, Math.max(0, strength)),
      negative_prompt: NEGATIVE,
      output_format: format, // png | jpeg | webp (게임에서는 전송량을 줄이려고 jpeg)
      seed: Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2_000_000_000),
    }),
  }), { abortSignal: signal });
  const out = JSON.parse(Buffer.from(res.body).toString('utf8'));
  if (out.finish_reasons?.[0]) throw Object.assign(new Error(out.finish_reasons[0]), { name: 'ValidationException' });
  if (!out.images?.[0]) throw new Error('이미지가 생성되지 않았어요.');
  return `data:image/${format};base64,${out.images[0]}`;
}

/** 현재 모드(svg / image)에 맞춰 그림 생성 */
const draw = (prompt, style) => (AI.MODE === 'image' ? generateImage(prompt, style) : drawSvg(prompt, style));

/** AWS 오류를 사용자에게 보여줄 한국어 메시지로 */
function friendlyError(e) {
  const name = e?.name || '';
  if (name === 'CredentialsProviderError' || /credential/i.test(e?.message)) return 'AWS 자격 증명이 없어요. .env 에 AWS 키를 넣거나 EC2 IAM 역할을 연결하세요.';
  if (name === 'AccessDeniedException' && /marketplace/i.test(e?.message)) return '이 모델은 AWS Marketplace 구독이 필요해요. Bedrock 콘솔에서 모델을 한 번 실행해 구독하세요.';
  if (name === 'AccessDeniedException') return 'Bedrock 권한이 없어요. IAM 정책(bedrock:InvokeModel)과 모델 사용 권한을 확인하세요.';
  if (name === 'ValidationException' && /blocked|filter|content/i.test(e?.message)) return '안전 필터에 걸렸어요. 다른 표현으로 바꿔 보세요.';
  if (name === 'ValidationException') return `요청이 거절됐어요: ${e.message}`;
  if (name === 'ThrottlingException') return '요청이 너무 많아요. 잠시 후 다시 시도하세요.';
  if (name === 'ResourceNotFoundException') return `모델을 찾을 수 없거나 지원이 종료됐어요: ${e.message}`;
  return e?.message || 'AI 요청 중 오류가 발생했어요.';
}

module.exports = {
  refinePrompt, quickLeak, translate, translateAndCheck, answerNames, generateImage, drawSvg, draw, sketchToImage, friendlyError,
  STYLES: Object.keys(STYLES), SKETCH_STYLES: Object.keys(SKETCH_STYLES),
};
