// 게임 진행 로직: 턴/라운드, 정답 판정, 점수, XP 지급, 입·퇴장
const db = require('../db');
const { GAME } = require('../config');
const { normalize } = require('../utils');
const { rooms, pickWords, roomState, listPublicRooms } = require('./rooms');

/** ✨ AI 보충의 정답 검사용 이름 목록을 미리 조회 (AWS 자격 증명이 없으면 조용히 건너뜀) */
function prefetchAnswerNames(word) {
  try { require('../services/bedrock').answerNames(word); } catch { /* AI 미설정 */ }
}

/** @param {import('socket.io').Server} io */
module.exports = function createEngine(io) {
  // ---------- 브로드캐스트 ----------
  let roomListTimer = null;
  function broadcastRoomList() {
    if (roomListTimer) return;
    roomListTimer = setTimeout(() => {
      roomListTimer = null;
      io.to('lobby').emit('roomList', listPublicRooms());
    }, 200);
  }
  function broadcastState(room) {
    for (const p of room.players) io.to(p.id).emit('state', roomState(room, p.id));
    broadcastRoomList();
  }
  const sysMsg = (room, text, kind = 'system') => io.to(room.code).emit('chat', { kind, text });

  function clearTimers(room) {
    clearTimeout(room.timer);
    room.hintTimers.forEach(clearTimeout);
    room.hintTimers = [];
    room.timer = null;
    room.pausedAt = null;
  }

  // ---------- ✨ AI 생성 중 타이머 일시정지 (기다린 시간만큼 턴 연장) ----------
  function pauseTurn(room) {
    if (room.state !== 'drawing' || room.pausedAt) return;
    room.pausedAt = Date.now();
    clearTimeout(room.timer);
    room.timer = null;
    broadcastState(room);
  }

  function resumeTurn(room) {
    if (room.state !== 'drawing' || !room.pausedAt) return;
    room.endsAt += Date.now() - room.pausedAt;
    room.pausedAt = null;
    room.timer = setTimeout(() => endTurn(room, 'timeout'), Math.max(0, room.endsAt - Date.now()));
    broadcastState(room);
  }

  // ---------- 진행 ----------
  function startGame(room) {
    room.players.forEach((p) => { p.score = 0; p.guessed = false; });
    room.round = 1;
    room.drawnThisRound = new Set();
    room.usedWords = new Set();
    io.to(room.code).emit('gameStarted');
    sysMsg(room, `게임 시작! 총 ${room.settings.rounds}라운드 (1라운드 = 모두 한 번씩 그리기)`);
    nextTurn(room);
  }

  function nextTurn(room) {
    clearTimers(room);
    let next = room.players.find((p) => !room.drawnThisRound.has(p.id));
    if (!next) {
      room.round += 1;
      room.drawnThisRound = new Set();
      if (room.round > room.settings.rounds) return endGame(room);
      sysMsg(room, `${room.round}라운드 시작!`);
      next = room.players[0];
    }
    room.drawnThisRound.add(next.id);
    Object.assign(room, {
      drawerId: next.id, word: null, customWord: false, revealed: new Set(), ops: [], state: 'choosing',
      turnId: room.turnId + 1, ai: { used: false, applied: false, image: null }, // ✨ AI 보충: 턴당 1회
    });
    room.players.forEach((p) => { p.guessed = false; });
    // 후보로 보여준 3개 모두 사용 처리 → 같은 게임에서 다시 안 나옴
    room.choices = pickWords(room.settings.category, 3, room.usedWords);
    room.choices.forEach((w) => room.usedWords.add(w));
    room.endsAt = Date.now() + GAME.CHOOSE_TIME * 1000;
    io.to(room.code).emit('clear');
    io.to(next.id).emit('chooseWord', room.choices);
    sysMsg(room, `${next.name}님이 제시어를 고르는 중...`);
    broadcastState(room);
    room.timer = setTimeout(() => chooseWord(room, room.choices[0]), GAME.CHOOSE_TIME * 1000);
  }

  function chooseWord(room, word, custom = false) {
    if (room.state !== 'choosing') return;
    if (!custom && !room.choices.includes(word)) return;
    clearTimers(room);
    Object.assign(room, { word, customWord: custom, state: 'drawing' });
    const total = room.settings.drawTime * 1000;
    room.endsAt = Date.now() + total;
    const drawer = room.players.find((p) => p.id === room.drawerId);
    const len = [...word].filter((c) => c !== ' ').length;
    sysMsg(room, `${drawer?.name}님이 그림을 그립니다! (${len}글자${custom ? ', ✍️ 직접 지정' : ''})`);
    prefetchAnswerNames(word);
    io.to(room.code).emit('turnStart');
    broadcastState(room);
    scheduleHints(room, word, total);
    room.timer = setTimeout(() => endTurn(room, 'timeout'), total);
  }

  /** 50%, 75% 시점에 한 글자씩 공개 (3글자 이상일 때) */
  function scheduleHints(room, word, total) {
    const letters = [...word].map((c, i) => (c === ' ' ? -1 : i)).filter((i) => i >= 0);
    const hintCount = letters.length >= 4 ? 2 : letters.length >= 3 ? 1 : 0;
    [0.5, 0.75].slice(0, hintCount).forEach((ratio) => {
      room.hintTimers.push(setTimeout(() => {
        const hidden = letters.filter((i) => !room.revealed.has(i));
        if (hidden.length <= 1) return;
        room.revealed.add(hidden[Math.floor(Math.random() * hidden.length)]);
        sysMsg(room, '💡 힌트 공개!', 'hint');
        broadcastState(room);
      }, total * ratio));
    });
  }

  function endTurn(room, reason) {
    if (room.state !== 'drawing' && room.state !== 'choosing') return;
    clearTimers(room);
    const { word } = room;
    const drawer = room.players.find((p) => p.id === room.drawerId);
    room.state = 'roundEnd';
    room.endsAt = Date.now() + GAME.ROUND_END_DELAY * 1000;
    // 출제자(로그인)가 이 턴 그림을 내 그림 보관함에 올릴 수 있도록 기록 (socket/gallery.js)
    room.lastTurn = word && drawer?.userId && (room.ops.length || room.ai?.image)
      ? {
        turnId: room.turnId, drawerId: drawer.id, userId: drawer.userId, word, aiUsed: !!room.ai?.applied, saved: false,
        aiPrompt: room.ai?.applied ? room.ai.prompt : null,
        aiSketch: room.ai?.applied ? room.ai.sketch : null,
        guessed: room.players.filter((p) => p.guessed).length, guessers: room.players.length - 1,
      }
      : null;
    if (word) {
      const msg = { allGuessed: '모두 맞혔습니다! 🎉', drawerLeft: '출제자가 나갔습니다.' }[reason] || '시간 종료!';
      sysMsg(room, `${msg} 정답은 「${word}」`, 'answer');
    } else {
      sysMsg(room, '출제자가 나가서 턴을 넘깁니다.');
    }
    io.to(room.code).emit('turnResult', {
      word,
      reason,
      drawer: drawer?.name ?? null,
      guessed: room.players.filter((p) => p.guessed).length,
      aiUsed: !!room.ai?.applied,
      aiPrompt: room.ai?.applied ? room.ai.prompt : null, // 출제자가 AI 에 쓴 설명 (턴 종료 후 공개)
      aiSketch: room.ai?.applied ? room.ai.sketch : null, // AI 보충 전 원본 스케치
      scores: room.players.map((p) => ({ name: p.name, score: p.score, gained: p.gained || 0 })),
    });
    room.players.forEach((p) => { p.gained = 0; });
    broadcastState(room);
    room.timer = setTimeout(() => nextTurn(room), GAME.ROUND_END_DELAY * 1000);
  }

  function endGame(room, aborted = false) {
    clearTimers(room);
    Object.assign(room, { state: 'lobby', drawerId: null, word: null, ai: null });
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    const ranking = sorted.map((p) => ({ id: p.id, name: p.name, score: p.score, level: p.level }));
    if (!aborted && sorted.length >= 2) awardXp(room, sorted).then(() => broadcastState(room));
    io.to(room.code).emit('gameOver', { ranking, aborted });
    sysMsg(room, aborted ? '게임이 중단되었습니다.' : `게임 종료! 🏆 우승: ${ranking[0]?.name ?? '-'}`, 'answer');
    broadcastState(room);
  }

  /** 로그인 유저 XP 지급: 점수 + 순위 보너스 (DB 오류가 나도 게임은 계속) */
  async function awardXp(room, sorted) {
    for (const [i, p] of sorted.entries()) {
      if (!p.userId) continue;
      try {
        const gained = p.score + (GAME.XP_RANK_BONUS[i] || 0);
        const before = db.levelFromXp((await db.userById(p.userId))?.xp ?? 0);
        await db.addResult(p.userId, gained, i === 0, p.score);
        const user = db.publicUser(await db.userById(p.userId));
        p.level = user.level;
        io.to(p.id).emit('xpGained', { gained, before, user, leveledUp: user.level > before });
      } catch (e) { console.error('[db] XP 지급 실패', e.message); }
    }
    await db.recordGame(room.code, sorted.length, room.settings.rounds, sorted[0]?.name ?? null)
      .catch((e) => console.error('[db] 게임 기록 실패', e.message));
  }

  // ---------- 정답 판정 ----------
  function handleGuess(room, player, text) {
    if (normalize(text) === normalize(room.word)) {
      player.guessed = true;
      const total = room.settings.drawTime * 1000;
      const remaining = Math.max(0, room.endsAt - (room.pausedAt || Date.now()));
      const order = room.players.filter((p) => p.guessed).length; // 몇 번째 정답자인지
      const gained = 50 + Math.round((remaining / total) * 50) + Math.max(0, 30 - (order - 1) * 10);
      player.score += gained;
      player.gained = (player.gained || 0) + gained;
      const drawer = room.players.find((p) => p.id === room.drawerId);
      const bonus = room.ai?.applied ? GAME.DRAWER_BONUS_AI : GAME.DRAWER_BONUS; // AI 보충을 쓰면 출제자 점수 감소
      if (drawer) { drawer.score += bonus; drawer.gained = (drawer.gained || 0) + bonus; }
      sysMsg(room, `🎯 ${player.name}님 정답! (+${gained})`, 'correct');
      io.to(room.code).emit('correct', { id: player.id, order });
      io.to(player.id).emit('youGuessed', room.word);
      broadcastState(room);
      if (room.players.filter((p) => p.id !== room.drawerId).every((p) => p.guessed)) endTurn(room, 'allGuessed');
      return;
    }
    // 거의 맞힘 (한 글자 차이) 안내 - 본인에게만
    const a = normalize(text), b = normalize(room.word);
    if (a.length === b.length && a.length >= 3 && [...a].filter((c, i) => c !== b[i]).length === 1) {
      io.to(player.id).emit('chat', { kind: 'hint', text: `「${text}」 거의 맞았어요!` });
    }
    io.to(room.code).emit('chat', { kind: 'user', name: player.name, text });
  }

  // ---------- 입장 / 퇴장 ----------
  async function joinRoom(socket, room, name) {
    // 계정 정보를 먼저 가져온 뒤(비동기) 인원·방 존재 여부를 확인해야 동시에 들어와도 6명을 넘지 않음
    let user = null;
    try { user = socket.data.userId ? await db.userById(socket.data.userId) : null; } catch (e) { console.error('[db]', e.message); }
    if (!rooms.has(room.code)) return socket.emit('errorMsg', '존재하지 않는 방입니다.');
    if (room.players.length >= GAME.MAX_PLAYERS) return socket.emit('errorMsg', '방이 가득 찼습니다.');
    if (!socket.connected || room.players.some((p) => p.id === socket.id)) return;
    const base = user ? user.nickname : name;
    let finalName = base;
    for (let n = 2; room.players.some((p) => p.name === finalName); n++) finalName = `${base}${n}`;
    socket.leave('lobby');
    socket.join(room.code);
    socket.data.roomCode = room.code;
    room.players.push({
      id: socket.id, name: finalName, score: 0, guessed: false, gained: 0,
      userId: user?.id ?? null, level: user ? db.levelFromXp(user.xp) : null,
    });
    socket.emit('joined', { code: room.code, me: socket.id, name: finalName });
    if (room.ai?.image) socket.emit('aiBackground', room.ai.image); // 중간 입장: AI 그림 배경 먼저
    socket.emit('replay', room.ops);
    sysMsg(room, `${finalName}님이 입장했습니다.`, 'join');
    broadcastState(room);
  }

  function leaveRoom(socket) {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return;
    socket.leave(room.code);
    socket.data.roomCode = null;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx === -1) return;
    const [player] = room.players.splice(idx, 1);
    sysMsg(room, `${player.name}님이 나갔습니다.`, 'leave');

    if (room.players.length === 0) {
      clearTimers(room);
      rooms.delete(room.code);
      broadcastRoomList();
      return;
    }
    if (room.hostId === player.id) {
      room.hostId = room.players[0].id;
      sysMsg(room, `${room.players[0].name}님이 방장이 되었습니다.`);
    }
    if (room.state !== 'lobby') {
      if (room.players.length < 2) {
        sysMsg(room, '인원이 부족해 게임을 종료합니다.');
        return endGame(room, true);
      }
      if (room.drawerId === player.id && (room.state === 'drawing' || room.state === 'choosing')) {
        return endTurn(room, 'drawerLeft');
      }
      if (room.state === 'drawing' && room.players.filter((p) => p.id !== room.drawerId).every((p) => p.guessed)) {
        return endTurn(room, 'allGuessed');
      }
    }
    broadcastState(room);
  }

  return {
    broadcastState, broadcastRoomList, sysMsg, startGame, chooseWord, handleGuess, joinRoom, leaveRoom,
    pauseTurn, resumeTurn,
  };
};
