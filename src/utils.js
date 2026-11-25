// 공통 유틸
/** 공백 정리 + 길이 제한 */
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** 정답 비교용: 공백 제거 + 소문자 */
const normalize = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
/** 0~1 정규화 좌표인지 (도형은 캔버스 밖 약간 허용) */
const inUnit = (v, margin = 0) => Number.isFinite(v) && v >= -margin && v <= 1 + margin;
const isHexColor = (c) => /^#[0-9a-fA-F]{6}$/.test(c);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

/** 이미지 data URL 에서 base64 본문만 추출 (형식이 틀리거나 maxBytes 초과면 null) */
const imageBase64 = (dataUrl, type, maxBytes) => {
  const m = new RegExp(`^data:image/${type};base64,([A-Za-z0-9+/=]+)$`).exec(String(dataUrl || ''));
  return m && m[1].length * 0.75 <= maxBytes ? m[1] : null;
};
const pngBase64 = (dataUrl, maxBytes) => imageBase64(dataUrl, 'png', maxBytes);
const jpegBase64 = (dataUrl, maxBytes) => imageBase64(dataUrl, 'jpeg', maxBytes);

module.exports = { clean, normalize, inUnit, isHexColor, clamp, shuffle, pngBase64, jpegBase64 };
