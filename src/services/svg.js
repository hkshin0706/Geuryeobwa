// AI가 만든 SVG 정리: 안전하지 않은 요소 제거 + 정답이 글자로 노출되지 않게 텍스트 제거
const SIZE = 512;

/** 모델 응답에서 <svg>...</svg> 만 꺼내 안전하게 정리. 실패 시 null */
function sanitizeSvg(raw) {
  const m = String(raw).match(/<svg[\s\S]*<\/svg>/i);
  if (!m) return null;
  let svg = m[0];

  svg = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(script|foreignObject|iframe|object|embed|style)[\s\S]*?<\/\s*\1\s*>/gi, '') // 위험 요소
    .replace(/<\s*(script|foreignObject|iframe|object|embed|image|use)\b[^>]*\/?>/gi, '')
    .replace(/<\s*(text|tspan|textPath|title|desc)[\s\S]*?<\/\s*\1\s*>/gi, '')                  // 글자 = 정답 노출
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')                                  // 이벤트 핸들러
    .replace(/\s(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '');                         // 외부 링크(내부 #id 만 허용)

  // 크기 통일: viewBox 없으면 추가, width/height 고정
  if (!/viewBox=/i.test(svg)) svg = svg.replace(/<svg/i, `<svg viewBox="0 0 ${SIZE} ${SIZE}"`);
  svg = svg.replace(/<svg([^>]*)>/i, (all, attrs) => {
    const cleaned = attrs.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*'|\S+)/gi, '');
    const ns = /xmlns=/.test(cleaned) ? '' : ' xmlns="http://www.w3.org/2000/svg"';
    return `<svg${ns}${cleaned} width="${SIZE}" height="${SIZE}">`;
  });

  // 도형이 거의 없으면 실패로 간주
  const shapes = (svg.match(/<(path|circle|ellipse|rect|polygon|polyline|line)\b/gi) || []).length;
  if (shapes < 3) return null;
  return svg;
}

const toDataUrl = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;

module.exports = { sanitizeSvg, toDataUrl };
