// 내 그림 보관함: 턴이 끝나면 출제자(로그인) 브라우저가 캔버스 JPEG 를 보내고,
// 서버가 저장소(S3)에 올린 뒤 DB 에 기록. 계정당 최근 STORAGE.KEEP_PER_USER 장만 유지
const crypto = require('crypto');
const db = require('../db');
const { STORAGE } = require('../config');
const { jpegBase64 } = require('../utils');
const storage = require('../services/storage');

/**
 * info: { word, aiUsed, aiPrompt, guessed, guessers }
 * sketchPng: AI 보충 전 원본 스케치 (AI 를 쓴 턴만, PNG Buffer)
 */
async function saveDrawing(userId, info, buffer, sketchPng = null) {
  // 경로: drawings/{계정 public_id}/{랜덤} — 순번·시각을 쓰지 않아 다른 사람 파일 경로를 추측할 수 없음
  const owner = (await db.userById(userId))?.public_id;
  if (!owner) throw new Error('계정을 찾을 수 없어요.');
  const base = `drawings/${owner}/${crypto.randomBytes(12).toString('base64url')}`;
  await storage.put(`${base}.jpg`, buffer, 'image/jpeg');
  if (sketchPng) await storage.put(`${base}_sketch.png`, sketchPng, 'image/png');
  await db.addDrawing(userId, info, `${base}.jpg`, sketchPng ? `${base}_sketch.png` : null);
  // 오래된 그림 정리 (파일 → DB 순서)
  for (const old of await db.oldDrawings(userId, STORAGE.KEEP_PER_USER)) {
    for (const key of [old.file_key, old.sketch_key].filter(Boolean)) {
      await storage.remove(key).catch((e) => console.error('[drawings] 삭제 실패', e.message));
    }
    await db.deleteDrawing(old.id);
  }
}

module.exports = function registerGallery({ socket, ctx }) {
  socket.on('saveDrawing', async (payload) => {
    const { room } = ctx();
    const turn = room?.lastTurn;
    // 방금 끝난 턴의 출제자 본인만, 한 번만
    if (!turn || turn.saved || turn.drawerId !== socket.id || turn.userId !== socket.data.userId) return;
    const b64 = jpegBase64(payload?.image, STORAGE.MAX_BYTES);
    if (!b64) return;
    turn.saved = true;
    try {
      // 원본 스케치는 클라이언트가 아니라 서버가 AI 요청 때 받아 둔 것을 사용
      const sketch = turn.aiSketch ? Buffer.from(turn.aiSketch.split(',')[1], 'base64') : null;
      await saveDrawing(turn.userId, turn, Buffer.from(b64, 'base64'), sketch);
      socket.emit('drawingSaved');
    } catch (e) {
      console.error('[drawings] 저장 실패', e.name, e.message);
    }
  });
};

module.exports.saveDrawing = saveDrawing;
