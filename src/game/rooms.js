// 방 저장소와 상태 직렬화 (게임 진행 로직은 engine.js)
const WORDS = require('./words');
const { GAME } = require('../config');
const { clamp, shuffle } = require('../utils');

/** @type {Map<string, Room>} */
const rooms = new Map();

const CATEGORIES = ['전체', ...Object.keys(WORDS)];

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

/** 클라이언트가 보낸 설정값 검증 (base: 기존 설정) */
function sanitizeSettings(s = {}, base = {}) {
  const out = { ...base };
  if (s.rounds !== undefined) out.rounds = clamp(parseInt(s.rounds, 10) || GAME.ROUNDS.default, GAME.ROUNDS.min, GAME.ROUNDS.max);
  if (GAME.DRAW_TIMES.includes(parseInt(s.drawTime, 10))) out.drawTime = parseInt(s.drawTime, 10);
  if (CATEGORIES.includes(s.category)) out.category = s.category;
  if (s.isPublic !== undefined) out.isPublic = s.isPublic !== false;
  return out;
}

function createRoom(hostId, settings) {
  const room = {
    code: makeCode(),
    hostId,
    players: [],
    state: 'lobby', // lobby | choosing | drawing | roundEnd
    settings: sanitizeSettings(settings, {
      rounds: GAME.ROUNDS.default, drawTime: GAME.DEFAULT_DRAW_TIME, category: '전체', isPublic: true,
    }),
    round: 0,
    drawerId: null,
    word: null,
    customWord: false,
    revealed: new Set(),
    choices: [],
    ops: [],
    timer: null,
    hintTimers: [],
    endsAt: null,
    drawnThisRound: new Set(),
    usedWords: new Set(),
  };
  rooms.set(room.code, room);
  return room;
}

/** exclude: 이번 게임에서 이미 나온 단어 (중복 방지) */
function pickWords(category, n, exclude = new Set()) {
  const all = category === '전체' || !WORDS[category]
    ? [...new Set(Object.values(WORDS).flat())]
    : [...new Set(WORDS[category])];
  let pool = all.filter((w) => !exclude.has(w));
  if (pool.length < n) { // 단어가 바닥나면 사용 기록을 비우고 다시 처음부터
    exclude.clear();
    pool = all;
  }
  return shuffle(pool).slice(0, n);
}

const maskWord = (word, revealed) => [...word].map((ch, i) => (ch === ' ' ? ' ' : revealed.has(i) ? ch : '_'));

function publicPlayers(room) {
  return room.players.map((p) => ({
    id: p.id, name: p.name, score: p.score, guessed: p.guessed,
    level: p.level, member: !!p.userId,
    isHost: p.id === room.hostId,
    isDrawer: room.state !== 'lobby' && p.id === room.drawerId,
  }));
}

/** 특정 플레이어에게 보낼 방 상태 (정답은 출제자/맞힌 사람/턴 종료 시에만) */
function roomState(room, forId) {
  const me = room.players.find((p) => p.id === forId);
  const showWord = forId === room.drawerId || room.state === 'roundEnd' || me?.guessed;
  return {
    code: room.code,
    state: room.state,
    settings: room.settings,
    players: publicPlayers(room),
    hostId: room.hostId,
    drawerId: room.drawerId,
    round: room.round,
    totalRounds: room.settings.rounds,
    turn: room.drawnThisRound.size,
    turnsInRound: room.players.length,
    endsAt: room.endsAt,
    now: Date.now(),
    customWord: !!room.customWord,
    word: room.word && showWord ? room.word : null,
    mask: room.word ? maskWord(room.word, room.revealed) : null,
  };
}

function listPublicRooms() {
  return [...rooms.values()]
    .filter((r) => r.settings.isPublic)
    .map((r) => ({
      code: r.code,
      host: r.players.find((p) => p.id === r.hostId)?.name ?? '',
      count: r.players.length,
      max: GAME.MAX_PLAYERS,
      state: r.state,
      category: r.settings.category,
    }));
}

module.exports = { rooms, createRoom, sanitizeSettings, pickWords, roomState, listPublicRooms };
