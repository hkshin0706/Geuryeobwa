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
  const t = parseInt(s.drawTime, 10);
  if (Number.isFinite(t)) { // 슬라이더 값: 범위 안으로 + 10초 단위
    const { min, max, step } = GAME.DRAW_TIME;
    out.drawTime = clamp(Math.round(t / step) * step, min, max);
  }
  if (CATEGORIES.includes(s.category)) out.category = s.category;
  if (s.isPublic !== undefined) out.isPublic = s.isPublic !== false;
  return out;
}

/** extra.title: 방 제목 (없으면 화면에서 "방장님의 방"으로 표시) */
function createRoom(hostId, settings, extra = {}) {
  const room = {
    code: makeCode(),
    title: String(extra.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 20),
    hostId,
    players: [],
    state: 'lobby', // lobby | choosing | drawing | roundEnd
    settings: sanitizeSettings(settings, {
      rounds: GAME.ROUNDS.default, drawTime: GAME.DRAW_TIME.default, category: '전체', isPublic: true,
    }),
    round: 0,
    drawerId: null,
    word: null,
    customWord: false,
    revealed: new Set(),
    choices: [],
    ops: [],
    turnId: 0,
    ai: null,      // { used, applied, image } ✨ AI 보충 상태 (턴마다 초기화)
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

/** 제시어가 속한 주제 (여러 주제에 있으면 첫 번째) */
const categoryOf = (word) => Object.keys(WORDS).find((c) => WORDS[c].includes(word)) || null;

/** 화면에 보여줄 주제: 그리는 중에는 실제 제시어의 주제, 직접 지정이면 '직접 지정', 그 외엔 방 설정 */
function topicOf(room) {
  if (room.word && (room.state === 'drawing' || room.state === 'roundEnd')) {
    return room.customWord ? '직접 지정' : categoryOf(room.word) || room.settings.category;
  }
  return room.settings.category;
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
    title: room.title,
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
    topic: topicOf(room),
    word: room.word && showWord ? room.word : null,
    mask: room.word ? maskWord(room.word, room.revealed) : null,
    ai: room.ai?.used ? (room.ai.applied ? 'done' : 'pending') : null,
    pausedLeft: room.pausedAt ? Math.max(0, room.endsAt - room.pausedAt) : null, // AI 생성 중 멈춘 남은 시간(ms)
  };
}

function listPublicRooms() {
  return [...rooms.values()]
    .filter((r) => r.settings.isPublic)
    .map((r) => ({
      code: r.code,
      title: r.title,
      host: r.players.find((p) => p.id === r.hostId)?.name ?? '',
      count: r.players.length,
      max: GAME.MAX_PLAYERS,
      state: r.state,
      category: r.settings.category,
    }));
}

module.exports = { rooms, createRoom, sanitizeSettings, pickWords, roomState, listPublicRooms };
