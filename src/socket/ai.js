// ✨ AI로 보충하기: 출제자의 캔버스 + 짧은 설명 → AI 완성 그림을 모두의 캔버스 배경으로
// 규칙: 턴당 1회, 사용하면 그 턴 출제자 점수 감소 (engine.handleGuess), 설명에 정답이 있으면 반려
const { AI } = require('../config');
const { clean, pngBase64 } = require('../utils');
const bedrock = require('../services/bedrock');
const quota = require('../services/aiQuota');

module.exports = function registerAi({ io, socket, engine, ctx }) {
  socket.on('aiFill', async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const { room } = ctx();
    if (!room || room.state !== 'drawing' || room.drawerId !== socket.id || !room.ai) return reply({ error: '지금은 사용할 수 없어요.' });
    if (room.ai.used) return reply({ error: '이번 턴에는 이미 사용했어요.' });
    const png = pngBase64(payload?.image, AI.SKETCH_MAX_BYTES);
    const prompt = clean(payload?.prompt, 100);
    if (!png) return reply({ error: '캔버스 이미지를 보낼 수 없어요.' });
    if (!prompt) return reply({ error: '무엇을 그렸는지 짧게 설명해 주세요.' });

    room.ai.used = true; // 처리 중 중복 요청 방지 (실패하면 되돌림)
    const { turnId } = room;
    const opsAtRequest = new Set(room.ops); // 요청 이후에 그린 선만 AI 그림 위에 남김 (되돌리기/지우기에도 안전)
    const stillMyTurn = () => room.turnId === turnId && room.state === 'drawing' && room.drawerId === socket.id;
    let charged = false;
    const started = Date.now();

    engine.pauseTurn(room); // 버튼을 누른 순간부터 그림이 나올 때까지 제한시간 멈춤
    try {
      // 1) 1차 정답 검사: 정답 단어/로마자 표기 (AI 없이 바로, 다른 사람에겐 알리지 않음)
      const quick = bedrock.quickLeak(prompt, room.word);
      if (quick.leak) throw Object.assign(new Error(`🚫 ${quick.reason}`), { userFacing: true });
      // 2) 영어 번역 + 2차 정답 검사(AI 가 아는 영어명·별칭)를 동시에 (약 1초, 반려되면 이미지 비용 없음)
      const { english, leak, reason } = await bedrock.translateAndCheck(prompt, room.word);
      if (leak) throw Object.assign(new Error(`🚫 ${reason}`), { userFacing: true });
      if (!stillMyTurn()) return reply({ error: '턴이 끝났어요.' });
      if (!(await quota.take())) throw Object.assign(new Error('오늘 AI 생성 한도를 다 썼어요.'), { userFacing: true });
      charged = true;

      engine.broadcastState(room);
      io.to(room.code).emit('aiPending');
      engine.sysMsg(room, '✨ 출제자가 AI 보충을 사용했어요! 그림이 나올 때까지 시간이 멈춰요 (이번 턴 출제자 점수 감소)', 'hint');

      // 3) 그림 생성. 40초가 넘으면 타이머만 다시 흐르게 하고 계속 기다림, 90초가 넘으면 요청 자체를 중단
      const judgedAt = Date.now();
      const abort = new AbortController();
      const abortTimer = setTimeout(() => abort.abort(), AI.SKETCH_ABORT_MS);
      const slowTimer = setTimeout(() => {
        if (!stillMyTurn()) return;
        engine.resumeTurn(room);
        engine.sysMsg(room, '⏳ AI가 늦어지고 있어요. 시간은 다시 흐르고, 그림은 도착하는 대로 바뀌어요.', 'hint');
      }, AI.SKETCH_PAUSE_MAX_MS);
      let image;
      try {
        image = await bedrock.sketchToImage(png, english, 'illust', 0.7, { format: 'jpeg', signal: abort.signal });
      } catch (err) {
        // 중단해도 AWS 쪽에서 생성이 끝나면 과금될 수 있으므로 한도는 돌려주지 않음
        if (abort.signal.aborted) throw Object.assign(new Error('AI 응답이 없어서 취소했어요.'), { userFacing: true, mayBeCharged: true });
        throw err;
      } finally {
        clearTimeout(abortTimer);
        clearTimeout(slowTimer);
      }
      console.log(`[aiFill] 검사·번역 ${judgedAt - started}ms + 생성 ${Date.now() - judgedAt}ms`);
      engine.resumeTurn(room);
      if (!stillMyTurn()) return reply({ error: '턴이 끝나서 AI 그림을 버렸어요.' });

      room.ops = room.ops.filter((op) => !opsAtRequest.has(op));
      // prompt·원본 스케치는 턴이 끝난 뒤에만 공개 (갤러리/내 그림 보관함에서 AI 그림과 비교)
      Object.assign(room.ai, { applied: true, image, prompt, sketch: `data:image/png;base64,${png}` });
      io.to(room.code).emit('aiImage', { image, ops: room.ops });
      engine.broadcastState(room);
      reply({ ok: true });
    } catch (e) {
      if (charged && !e.mayBeCharged) await quota.refund();
      if (room.turnId === turnId && room.ai) room.ai.used = false; // 실패하면 다시 시도 가능
      if (room.turnId === turnId) engine.resumeTurn(room);
      if (charged) {
        io.to(room.code).emit('aiCancel');
        engine.sysMsg(room, 'AI 보충이 실패했어요. 출제자 점수는 그대로예요.', 'system');
        engine.broadcastState(room);
      }
      console.error('[aiFill] 실패', e.userFacing ? `(안내) ${e.message}` : `${e.name} ${e.message}`);
      reply({ error: e.userFacing ? e.message : bedrock.friendlyError(e) });
    }
  });
};
