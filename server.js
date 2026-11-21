// 그려봐! - 실시간 그림 맞히기 게임 서버
process.removeAllListeners('warning'); // node:sqlite ExperimentalWarning 숨김
const os = require('os');
const path = require('path');
// .env 파일이 있으면 환경변수로 불러오기 (ADMIN_PASSWORD 등)
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* .env 없음 */ }
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const WORDS = require('./words');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('hex');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5 });
const startedAt = Date.now();

app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() }));

// 로컬(localhost)에서 열었을 때 초대 QR에 쓸 이 PC의 사설 IPv4 (같은 Wi-Fi의 휴대폰 접속용)
function lanIp() {
  const VIRTUAL = /vethernet|vmware|virtualbox|vbox|hamachi|wsl|docker|loopback|tailscale|zerotier|hyper-v/i;
  const cands = Object.entries(os.networkInterfaces())
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([name, list]) => (list || []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ name, ip: i.address })));
  const rank = ({ name, ip }) => (/wi-?fi|wlan|wireless|en0/i.test(name) ? 0 : 10)
    + (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 5);
  return cands.sort((a, b) => rank(a) - rank(b))[0]?.ip ?? null;
}
app.get('/api/lan-ip', (req, res) => {
  // 로컬 개발 환경에서만 응답 (배포 서버에서는 사설 IP를 노출하지 않음)
  if (!['localhost', '127.0.0.1', '::1'].includes(req.hostname)) return res.json({ ip: null });
  res.json({ ip: lanIp(), port: PORT });
});

// ---------- 상수 ----------
const MAX_PLAYERS = 6;
const CHOOSE_TIME = 15;       // 단어 선택 시간(초) - 직접 입력 고려해 15초
const ROUND_END_DELAY = 5;    // 라운드 결과 표시 시간(초)
const DRAW_TIMES = [30, 60, 80, 100];
const REACTIONS = ['😂', '👍', '🔥', '😮', '❤️', '🤔'];
const SHAPES = ['line', 'rect', 'circle', 'frect', 'fcircle'];

/** @type {Map<string, any>} */
const rooms = new Map();

// ---------- 유틸 ----------
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const normalize = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
const finite01 = (v) => Number.isFinite(v) && v >= -0.05 && v <= 1.05;

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

// exclude: 이번 게임에서 이미 나온 단어 (중복 방지)
function pickWords(category, n, exclude = new Set()) {
  const all = category === '전체' || !WORDS[category]
    ? [...new Set(Object.values(WORDS).flat())]
    : [...new Set(WORDS[category])];
  let pool = all.filter((w) => !exclude.has(w));
  if (pool.length < n) {
    exclude.clear(); // 단어가 바닥나면 사용 기록을 비우고 다시 처음부터
    pool = all;
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}

function maskWord(word, revealed) {
  return [...word].map((ch, i) => (ch === ' ' ? ' ' : revealed.has(i) ? ch : '_'));
}

function publicPlayers(room) {
  return room.players.map((p) => ({
    id: p.id, name: p.name, score: p.score, guessed: p.guessed,
    level: p.level, member: !!p.userId,
    isHost: p.id === room.hostId,
    isDrawer: room.state !== 'lobby' && p.id === room.drawerId,
  }));
}

function roomState(room, forId) {
  const isDrawer = forId === room.drawerId;
  const showWord = isDrawer || room.state === 'roundEnd' || (room.players.find((p) => p.id === forId)?.guessed);
  return {
    code: room.code,
    state: room.state,
    settings: room.settings,
    players: publicPlayers(room),
    hostId: room.hostId,
    drawerId: room.drawerId,
    round: room.round,
    totalRounds: room.settings.rounds,
    turn: room.drawnThisRound ? room.drawnThisRound.size : 0,
    turnsInRound: room.players.length,
    endsAt: room.endsAt,
    now: Date.now(),
    customWord: !!room.customWord,
    word: room.word && showWord ? room.word : null,
    mask: room.word ? maskWord(room.word, room.revealed) : null,
  };
}

function broadcastState(room) {
  for (const p of room.players) io.to(p.id).emit('state', roomState(room, p.id));
  broadcastRoomList();
}

function sysMsg(room, text, kind = 'system') {
  io.to(room.code).emit('chat', { kind, text });
}

function listRooms() {
  return [...rooms.values()]
    .filter((r) => r.settings.isPublic)
    .map((r) => ({
      code: r.code,
      host: r.players.find((p) => p.id === r.hostId)?.name ?? '',
      count: r.players.length,
      max: MAX_PLAYERS,
      state: r.state,
      category: r.settings.category,
    }));
}

let roomListTimer = null;
function broadcastRoomList() {
  if (roomListTimer) return;
  roomListTimer = setTimeout(() => {
    roomListTimer = null;
    io.to('lobby').emit('roomList', listRooms());
  }, 200);
}

function clearTimers(room) {
  clearTimeout(room.timer);
  for (const t of room.hintTimers) clearTimeout(t);
  room.hintTimers = [];
  room.timer = null;
}

// ---------- 게임 진행 ----------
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
  room.drawerId = next.id;
  room.word = null;
  room.customWord = false;
  room.revealed = new Set();
  room.ops = [];
  room.players.forEach((p) => { p.guessed = false; });
  room.state = 'choosing';
  // 후보로 보여준 3개 모두 사용 처리 → 같은 게임에서 다시 안 나옴
  room.choices = pickWords(room.settings.category, 3, room.usedWords);
  room.choices.forEach((w) => room.usedWords.add(w));
  room.endsAt = Date.now() + CHOOSE_TIME * 1000;
  io.to(room.code).emit('clear');
  io.to(next.id).emit('chooseWord', room.choices);
  sysMsg(room, `${next.name}님이 제시어를 고르는 중...`);
  broadcastState(room);
  room.timer = setTimeout(() => chooseWord(room, room.choices[0]), CHOOSE_TIME * 1000);
}

function chooseWord(room, word, custom = false) {
  if (room.state !== 'choosing') return;
  if (!custom && !room.choices.includes(word)) return;
  clearTimers(room);
  room.word = word;
  room.customWord = custom;
  room.state = 'drawing';
  const total = room.settings.drawTime * 1000;
  room.endsAt = Date.now() + total;
  const drawer = room.players.find((p) => p.id === room.drawerId);
  const len = [...word].filter((c) => c !== ' ').length;
  sysMsg(room, `${drawer?.name}님이 그림을 그립니다! (${len}글자${custom ? ', ✍️ 직접 지정' : ''})`);
  io.to(room.code).emit('turnStart');
  broadcastState(room);

  // 힌트: 50%, 75% 시점에 한 글자씩 공개 (3글자 이상일 때)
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

  room.timer = setTimeout(() => endTurn(room, 'timeout'), total);
}

function endTurn(room, reason) {
  if (room.state !== 'drawing' && room.state !== 'choosing') return;
  clearTimers(room);
  const word = room.word;
  const drawer = room.players.find((p) => p.id === room.drawerId);
  room.state = 'roundEnd';
  room.endsAt = Date.now() + ROUND_END_DELAY * 1000;
  if (word) {
    const msg = reason === 'allGuessed' ? '모두 맞혔습니다! 🎉' : reason === 'drawerLeft' ? '출제자가 나갔습니다.' : '시간 종료!';
    sysMsg(room, `${msg} 정답은 「${word}」`, 'answer');
  } else {
    sysMsg(room, '출제자가 나가서 턴을 넘깁니다.');
  }
  io.to(room.code).emit('turnResult', {
    word,
    reason,
    drawer: drawer?.name ?? null,
    guessed: room.players.filter((p) => p.guessed).length,
    scores: room.players.map((p) => ({ name: p.name, score: p.score, gained: p.gained || 0 })),
  });
  room.players.forEach((p) => { p.gained = 0; });
  broadcastState(room);
  room.timer = setTimeout(() => nextTurn(room), ROUND_END_DELAY * 1000);
}

function endGame(room, aborted = false) {
  clearTimers(room);
  room.state = 'lobby';
  room.drawerId = null;
  room.word = null;
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  const ranking = sorted.map((p) => ({ id: p.id, name: p.name, score: p.score, level: p.level }));

  // 로그인 유저 XP 지급: 점수 + 순위 보너스 (중도 종료 시 지급 안 함)
  if (!aborted && sorted.length >= 2) {
    const BONUS = [100, 50, 25];
    sorted.forEach((p, i) => {
      if (!p.userId) return;
      const gained = p.score + (BONUS[i] || 0);
      const before = db.levelFromXp(db.userById(p.userId)?.xp ?? 0);
      db.addResult(p.userId, gained, i === 0, p.score);
      const user = db.publicUser(db.userById(p.userId));
      p.level = user.level;
      io.to(p.id).emit('xpGained', { gained, before, user, leveledUp: user.level > before });
    });
    try { db.recordGame(room.code, sorted.length, room.settings.rounds, sorted[0]?.name ?? null); } catch (e) { console.error(e); }
  }

  io.to(room.code).emit('gameOver', { ranking, aborted });
  sysMsg(room, aborted ? '게임이 중단되었습니다.' : `게임 종료! 🏆 우승: ${ranking[0]?.name ?? '-'}`, 'answer');
  broadcastState(room);
}

function handleGuess(room, player, text) {
  if (normalize(text) === normalize(room.word)) {
    player.guessed = true;
    const total = room.settings.drawTime * 1000;
    const remaining = Math.max(0, room.endsAt - Date.now());
    const order = room.players.filter((p) => p.guessed).length; // 몇 번째 정답자인지
    const gained = 50 + Math.round((remaining / total) * 50) + Math.max(0, 30 - (order - 1) * 10);
    player.score += gained;
    player.gained = (player.gained || 0) + gained;
    const drawer = room.players.find((p) => p.id === room.drawerId);
    if (drawer) { drawer.score += 25; drawer.gained = (drawer.gained || 0) + 25; }
    sysMsg(room, `🎯 ${player.name}님 정답! (+${gained})`, 'correct');
    io.to(room.code).emit('correct', { id: player.id, order });
    io.to(player.id).emit('youGuessed', room.word);
    broadcastState(room);
    const guessers = room.players.filter((p) => p.id !== room.drawerId);
    if (guessers.every((p) => p.guessed)) endTurn(room, 'allGuessed');
    return;
  }
  // 거의 맞힘 (한 글자 차이) 안내 - 본인에게만
  const a = normalize(text), b = normalize(room.word);
  if (a.length === b.length && a.length >= 3 && [...a].filter((c, i) => c !== b[i]).length === 1) {
    io.to(player.id).emit('chat', { kind: 'hint', text: `「${text}」 거의 맞았어요!` });
  }
  io.to(room.code).emit('chat', { kind: 'user', name: player.name, text });
}

function removePlayer(socket) {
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
    if (room.state === 'drawing') {
      const guessers = room.players.filter((p) => p.id !== room.drawerId);
      if (guessers.every((p) => p.guessed)) return endTurn(room, 'allGuessed');
    }
  }
  broadcastState(room);
}

function joinRoom(socket, room, name) {
  if (room.players.length >= MAX_PLAYERS) return socket.emit('errorMsg', '방이 가득 찼습니다.');
  const user = socket.data.userId ? db.userById(socket.data.userId) : null;
  const base = user ? user.nickname : name;
  let finalName = base;
  let n = 2;
  while (room.players.some((p) => p.name === finalName)) finalName = `${base}${n++}`;
  socket.leave('lobby');
  socket.join(room.code);
  socket.data.roomCode = room.code;
  room.players.push({
    id: socket.id, name: finalName, score: 0, guessed: false, gained: 0,
    userId: user?.id ?? null, level: user ? db.levelFromXp(user.xp) : null,
  });
  socket.emit('joined', { code: room.code, me: socket.id, name: finalName });
  socket.emit('replay', room.ops);
  sysMsg(room, `${finalName}님이 입장했습니다.`, 'join');
  broadcastState(room);
}

// ---------- 계정 API ----------
const authHits = new Map(); // 간단한 로그인 시도 제한 (IP당 1분 20회)
function rateLimited(ip) {
  const now = Date.now();
  const hits = (authHits.get(ip) || []).filter((t) => now - t < 60_000);
  hits.push(now);
  authHits.set(ip, hits);
  return hits.length > 20;
}
const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');

app.post('/api/signup', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: '잠시 후 다시 시도하세요.' });
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const nickname = clean(req.body?.nickname, 12);
  if (!/^[a-z0-9_]{4,16}$/.test(username)) return res.status(400).json({ error: '아이디는 영문 소문자/숫자/_ 4~16자입니다.' });
  if (password.length < 6 || password.length > 64) return res.status(400).json({ error: '비밀번호는 6~64자입니다.' });
  if (!nickname) return res.status(400).json({ error: '닉네임을 입력하세요.' });
  const { user, error } = db.createUser(username, password, nickname);
  if (error) return res.status(409).json({ error });
  res.json({ token: db.createSession(user.id), user: db.publicUser(user) });
});

app.post('/api/login', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: '잠시 후 다시 시도하세요.' });
  const user = db.login(String(req.body?.username ?? '').trim().toLowerCase(), String(req.body?.password ?? ''));
  if (!user) return res.status(401).json({ error: '아이디 또는 비밀번호가 틀렸습니다.' });
  res.json({ token: db.createSession(user.id), user: db.publicUser(user) });
});

app.post('/api/logout', (req, res) => {
  db.deleteSession(bearer(req));
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const user = db.userByToken(bearer(req));
  if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });
  res.json({ user: db.publicUser(user) });
});

app.post('/api/nickname', (req, res) => {
  const user = db.userByToken(bearer(req));
  if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });
  const nickname = clean(req.body?.nickname, 12);
  if (!nickname) return res.status(400).json({ error: '닉네임을 입력하세요.' });
  db.setNickname(user.id, nickname);
  res.json({ user: db.publicUser(db.userById(user.id)) });
});

app.get('/api/leaderboard', (req, res) => res.json(db.leaderboard(10)));

// ---------- 관리자 ----------
function adminAuth(req, res, next) {
  const [type, value] = (req.headers.authorization || '').split(' ');
  if (type === 'Basic' && value) {
    const [user, pass = ''] = Buffer.from(value, 'base64').toString().split(':');
    const a = Buffer.from(pass), b = Buffer.from(ADMIN_PASSWORD);
    if (user === 'admin' && a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  }
  res.set('WWW-Authenticate', 'Basic realm="admin"').status(401).send('관리자 인증이 필요합니다.');
}

// EC2 인스턴스 메타데이터 (IMDSv2) - 로컬에서는 null
let ec2Meta = null;
async function loadEc2Meta() {
  const base = 'http://169.254.169.254/latest';
  const opt = (extra = {}) => ({ signal: AbortSignal.timeout(800), ...extra });
  try {
    const token = await (await fetch(`${base}/api/token`, opt({ method: 'PUT', headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '21600' } }))).text();
    const get = async (p) => (await fetch(`${base}/meta-data/${p}`, opt({ headers: { 'X-aws-ec2-metadata-token': token } }))).text();
    const [instanceId, instanceType, az, localIp, publicIp] = await Promise.all(
      ['instance-id', 'instance-type', 'placement/availability-zone', 'local-ipv4', 'public-ipv4'].map((p) => get(p).catch(() => null)),
    );
    ec2Meta = { instanceId, instanceType, az, localIp, publicIp };
  } catch { ec2Meta = null; }
}
loadEc2Meta();

app.get('/admin', adminAuth, (req, res) => res.sendFile(path.join(__dirname, 'private', 'admin.html')));
app.get('/api/admin/stats', adminAuth, (req, res) => {
  const mem = process.memoryUsage();
  const ips = Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list || []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ name, address: i.address })));
  res.json({
    server: {
      hostname: os.hostname(),
      platform: `${os.type()} ${os.release()}`,
      node: process.version,
      uptime: process.uptime(),
      startedAt,
      cpus: os.cpus().length,
      loadavg: os.loadavg(),
      memTotal: os.totalmem(),
      memFree: os.freemem(),
      rss: mem.rss,
      heapUsed: mem.heapUsed,
      ips,
      ec2: ec2Meta,
    },
    live: {
      connections: io.engine.clientsCount,
      rooms: rooms.size,
      players: [...rooms.values()].reduce((n, r) => n + r.players.length, 0),
      roomList: [...rooms.values()].map((r) => ({
        code: r.code, state: r.state, round: r.round, totalRounds: r.settings.rounds,
        category: r.settings.category, isPublic: r.settings.isPublic,
        players: r.players.map((p) => ({ name: p.name, score: p.score, member: !!p.userId, host: p.id === r.hostId, drawer: p.id === r.drawerId })),
      })),
    },
    db: db.stats(),
  });
});

// ---------- 소켓 ----------
io.use((socket, next) => {
  const user = db.userByToken(socket.handshake.auth?.token);
  socket.data.userId = user?.id ?? null;
  next();
});

io.on('connection', (socket) => {
  socket.join('lobby');
  socket.emit('roomList', listRooms());

  socket.on('createRoom', ({ name, settings } = {}) => {
    name = clean(name, 12);
    if (!name && !socket.data.userId) return socket.emit('errorMsg', '닉네임을 입력하세요.');
    removePlayer(socket);
    const s = settings || {};
    const room = {
      code: makeCode(),
      hostId: socket.id,
      players: [],
      state: 'lobby',
      settings: {
        rounds: Math.min(5, Math.max(1, parseInt(s.rounds, 10) || 2)),
        drawTime: DRAW_TIMES.includes(parseInt(s.drawTime, 10)) ? parseInt(s.drawTime, 10) : 80,
        category: s.category === '전체' || WORDS[s.category] ? s.category : '전체',
        isPublic: s.isPublic !== false,
      },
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
    joinRoom(socket, room, name);
  });

  socket.on('joinRoom', ({ code, name } = {}) => {
    name = clean(name, 12);
    code = clean(code, 5).toUpperCase();
    if (!name && !socket.data.userId) return socket.emit('errorMsg', '닉네임을 입력하세요.');
    const room = rooms.get(code);
    if (!room) return socket.emit('errorMsg', '존재하지 않는 방입니다.');
    if (socket.data.roomCode === code) return;
    removePlayer(socket);
    joinRoom(socket, room, name);
  });

  socket.on('leaveRoom', () => {
    removePlayer(socket);
    socket.join('lobby');
    socket.emit('roomList', listRooms());
  });

  socket.on('updateSettings', (s = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    if (s.rounds) room.settings.rounds = Math.min(5, Math.max(1, parseInt(s.rounds, 10) || 2));
    if (DRAW_TIMES.includes(parseInt(s.drawTime, 10))) room.settings.drawTime = parseInt(s.drawTime, 10);
    if (s.category === '전체' || WORDS[s.category]) room.settings.category = s.category;
    broadcastState(room);
  });

  socket.on('startGame', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    if (room.players.length < 2) return socket.emit('errorMsg', '2명 이상 있어야 시작할 수 있어요.');
    startGame(room);
  });

  // word: 후보 단어(string) 또는 { custom: '직접 입력한 단어' }
  socket.on('chooseWord', (word) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.drawerId !== socket.id || room.state !== 'choosing') return;
    if (word && typeof word === 'object') {
      const custom = clean(word.custom, 12);
      if (!custom || !/[\p{L}\p{N}]/u.test(custom)) return socket.emit('errorMsg', '제시어를 1~12자로 입력하세요.');
      return chooseWord(room, custom, true);
    }
    chooseWord(room, word);
  });

  socket.on('draw', (op) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.state !== 'drawing' || room.drawerId !== socket.id || !op) return;
    const sid = String(op.sid).slice(0, 20);
    const c = /^#[0-9a-fA-F]{6}$/.test(op.c) ? op.c : '#000000';
    const w = Math.min(60, Math.max(1, +op.w || 4));
    let safe;
    if (op.t === 'fill') {
      safe = { t: 'fill', sid, x: +op.x, y: +op.y, c };
      if (![safe.x, safe.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return;
    } else if (op.t === 'shape') {
      if (!SHAPES.includes(op.k)) return;
      safe = { t: 'shape', k: op.k, sid, c, w, x0: +op.x0, y0: +op.y0, x1: +op.x1, y1: +op.y1 };
      if (![safe.x0, safe.y0, safe.x1, safe.y1].every(finite01)) return;
    } else {
      safe = { sid, c, w, x0: +op.x0, y0: +op.y0, x1: +op.x1, y1: +op.y1 };
      if ([safe.x0, safe.y0, safe.x1, safe.y1].some((v) => !Number.isFinite(v))) return;
    }
    if (room.ops.length > 20000) return;
    room.ops.push(safe);
    socket.to(room.code).emit('draw', safe);
  });

  socket.on('undo', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.state !== 'drawing' || room.drawerId !== socket.id || !room.ops.length) return;
    const lastSid = room.ops[room.ops.length - 1].sid;
    room.ops = room.ops.filter((o) => o.sid !== lastSid);
    io.to(room.code).emit('replay', room.ops);
  });

  socket.on('clearCanvas', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.state !== 'drawing' || room.drawerId !== socket.id) return;
    room.ops = [];
    io.to(room.code).emit('clear');
  });

  socket.on('react', (emoji) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !REACTIONS.includes(emoji)) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    const now = Date.now();
    if (player.lastReact && now - player.lastReact < 250) return;
    player.lastReact = now;
    io.to(room.code).emit('react', { id: socket.id, emoji });
  });

  socket.on('chat', (text) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return;
    text = clean(text, 60);
    if (!text) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    const now = Date.now();
    if (player.lastChat && now - player.lastChat < 300) { // 도배 방지
      return socket.emit('chat', { kind: 'hint', text: '조금 천천히 입력해 주세요!' });
    }
    player.lastChat = now;

    if (room.state === 'drawing') {
      if (socket.id === room.drawerId) {
        if (normalize(text).includes(normalize(room.word))) {
          return socket.emit('chat', { kind: 'hint', text: '정답을 채팅으로 말할 수 없어요!' });
        }
      } else if (player.guessed) {
        // 이미 맞힌 사람의 채팅은 맞힌 사람/출제자에게만 보임
        const targets = room.players.filter((p) => p.guessed || p.id === room.drawerId);
        for (const t of targets) io.to(t.id).emit('chat', { kind: 'guessed', name: player.name, text });
        return;
      } else {
        return handleGuess(room, player, text);
      }
    }
    io.to(room.code).emit('chat', { kind: 'user', name: player.name, text });
  });

  socket.on('disconnect', () => removePlayer(socket));
});

server.listen(PORT, () => {
  console.log(`그려봐! 서버 실행 중: http://localhost:${PORT}`);
  console.log(`관리자 페이지: http://localhost:${PORT}/admin  (아이디: admin / 비밀번호: ${process.env.ADMIN_PASSWORD ? '환경변수 ADMIN_PASSWORD' : ADMIN_PASSWORD})`);
});
