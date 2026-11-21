// 간단한 IP별 요청 제한 (메모리 기반)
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
    const list = (hits.get(req.ip) || []).filter((t) => now - t < windowMs);
    list.push(now);
    hits.set(req.ip, list);
    if (list.length > max) return res.status(429).json({ error: message });
    next();
  };
};
