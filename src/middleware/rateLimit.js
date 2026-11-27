// 간단한 IP별 요청 제한 (메모리 기반)

/**
 * 실제 접속자 IP
 * CloudFront 를 거치면 req.ip 는 CloudFront 서버 IP 라 모든 사용자가 같은 IP 로 보임
 * → CloudFront 가 붙여 주는 CloudFront-Viewer-Address("IP:포트") 헤더를 우선 사용
 */
function clientIp(req) {
  const viewer = req.headers['cloudfront-viewer-address'];
  if (typeof viewer === 'string' && viewer) return viewer.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return req.ip;
}

module.exports = function rateLimit({ windowMs, max, message = '잠시 후 다시 시도하세요.' }) {
  const hits = new Map();
  setInterval(() => { // 오래된 기록 정리
    const now = Date.now();
    for (const [ip, list] of hits) {
      const recent = list.filter((t) => now - t < windowMs);
      if (recent.length) hits.set(ip, recent); else hits.delete(ip);
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = clientIp(req);
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    list.push(now);
    hits.set(ip, list);
    if (list.length > max) return res.status(429).json({ error: message });
    next();
  };
};
module.exports.clientIp = clientIp;
