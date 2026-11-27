// Express 4 는 async 핸들러의 오류를 잡지 못함 → 감싸서 오류 처리 미들웨어로 넘김
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
