/* 그려봐! 클라이언트 */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const storage = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };

  // 소켓: 연결할 때마다 저장된 로그인 토큰을 함께 보냄
  const socket = io({ auth: (cb) => cb({ token: storage.get('token') || '' }) });

  // ---------- 상태 ----------
  let me = null;           // 내 socket id
  let state = null;        // 서버에서 받은 방 상태
  let clockOffset = 0;     // 서버시간 - 클라이언트시간
  let choices = [];        // 내가 고를 단어 후보
  let customOpen = false;  // 제시어 직접 입력창 열림 여부
  let lastResult = null;   // 직전 턴 결과
  let lastRanking = null;  // 직전 게임 순위
  let lastXp = null;       // 직전 게임 XP 결과
  let gallery = [];        // 이번 게임 그림들
  let account = null;      // 로그인 계정 정보
  let timerHandle = null;
  let lastTickSec = null;

  // ---------- 공통 UI ----------
  function show(screen) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === screen));
    if (screen === 'home') loadLeaderboard();
  }
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  const AVATAR_COLORS = ['#ff6b4a', '#3bb6a4', '#ffb627', '#7a6cf0', '#f05fa3', '#4aa3ff', '#8bc34a', '#ff8f3d', '#9c6b4a', '#26a69a'];
  function colorFor(name) {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }
  async function api(path, body) {
    const token = storage.get('token');
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || '요청 실패'), { status: res.status });
    return data;
  }

  // ---------- 패널(모달) ----------
  function openModal(id, focusId) {
    $(id).classList.remove('hidden');
    if (focusId) setTimeout(() => { $(focusId).focus(); $(focusId).select?.(); }, 30);
  }
  function closeModal(id) { $(id).classList.add('hidden'); }
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m || e.target.closest('[data-close]')) closeModal(m.id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal:not(.hidden)').forEach((m) => closeModal(m.id));
      closeShapePopover();
    }
  });

  // ---------- 효과음 토글 ----------
  function renderSound() {
    ['soundBtnHome', 'soundBtnGame'].forEach((id) => { $(id).textContent = Sound.muted ? '🔇' : '🔊'; });
  }
  ['soundBtnHome', 'soundBtnGame'].forEach((id) => { $(id).onclick = () => { Sound.toggle(); renderSound(); }; });
  renderSound();

  // ---------- 닉네임 / 프로필 ----------
  const ADJ = ['멋쟁이', '졸린', '배고픈', '용감한', '수줍은', '신난', '느긋한', '반짝이는', '엉뚱한', '씩씩한',
    '말랑한', '까칠한', '행복한', '부지런한', '심심한', '날쌘', '귀여운', '똑똑한', '덜렁대는', '춤추는'];
  const NOUN = ['토마토', '고양이', '펭귄', '감자', '수박', '다람쥐', '오리', '호랑이', '판다', '고구마',
    '햄스터', '복숭아', '너구리', '만두', '부엉이', '당근', '코알라', '붕어빵', '두더지', '레몬'];
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const randomName = () => `${pick(ADJ)} ${pick(NOUN)}`;

  let guestName = (storage.get('name') || '').trim().slice(0, 12) || randomName();
  storage.set('name', guestName);
  const myName = () => (account ? account.nickname : guestName);

  function renderProfile() {
    const name = myName();
    $('profileName').textContent = name;
    $('profileAvatar').textContent = [...name][0] || '?';
    $('profileAvatar').style.background = colorFor(name);
    $('loginBtn').classList.toggle('hidden', !!account);
    $('profileXp').classList.toggle('hidden', !account);
    if (account) {
      $('profileLabel').innerHTML = `<span class="lv">Lv.${account.level}</span>@${esc(account.username)}`;
      $('profileXp').firstElementChild.style.width = `${Math.round(account.progress * 100)}%`;
    } else {
      $('profileLabel').textContent = '게스트';
    }
  }

  $('profileSettingsBtn').onclick = () => {
    $('nameInput').value = myName();
    $('accountInfo').classList.toggle('hidden', !account);
    $('logoutBtn').classList.toggle('hidden', !account);
    if (account) {
      $('accountInfo').innerHTML = `
        <div><span class="lv">Lv.${account.level}</span><b>@${esc(account.username)}</b></div>
        <div class="xp-bar"><i style="width:${Math.round(account.progress * 100)}%"></i></div>
        <div class="muted small">XP ${account.xp} / ${account.nextLevelXp} · ${account.games}게임 · ${account.wins}승</div>`;
    }
    openModal('nameModal', 'nameInput');
  };
  $('randomNameBtn').onclick = () => { $('nameInput').value = randomName(); $('nameInput').focus(); };
  async function saveName() {
    const name = $('nameInput').value.replace(/\s+/g, ' ').trim().slice(0, 12);
    if (!name) { toast('닉네임을 입력하세요'); return; }
    if (account) {
      try { account = (await api('/api/nickname', { nickname: name })).user; } catch (e) { toast(e.message); return; }
    } else {
      guestName = name;
      storage.set('name', guestName);
    }
    renderProfile();
    closeModal('nameModal');
    toast('닉네임을 저장했어요');
  }
  $('saveNameBtn').onclick = saveName;
  $('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveName(); });

  // ---------- 로그인 / 회원가입 ----------
  let authTab = 'login';
  function setAuthTab(tab) {
    authTab = tab;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    document.querySelectorAll('.signup-only').forEach((el) => el.classList.toggle('hidden', tab !== 'signup'));
    $('authSubmit').textContent = tab === 'login' ? '로그인' : '가입하기';
    $('authPass').autocomplete = tab === 'login' ? 'current-password' : 'new-password';
    $('authError').textContent = '';
  }
  document.querySelectorAll('.tab').forEach((t) => { t.onclick = () => setAuthTab(t.dataset.tab); });
  $('loginBtn').onclick = () => {
    setAuthTab('login');
    $('authNick').value = guestName;
    openModal('authModal', 'authUser');
  };
  function reconnect() { socket.disconnect(); socket.connect(); }
  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('authError').textContent = '';
    const body = { username: $('authUser').value.trim(), password: $('authPass').value };
    if (authTab === 'signup') body.nickname = $('authNick').value.trim();
    try {
      const data = await api(authTab === 'login' ? '/api/login' : '/api/signup', body);
      storage.set('token', data.token);
      account = data.user;
      $('authPass').value = '';
      closeModal('authModal');
      renderProfile();
      reconnect();
      toast(authTab === 'login' ? `${account.nickname}님 환영해요!` : '가입 완료! 이제 레벨이 기록돼요 🎉');
    } catch (err) {
      $('authError').textContent = err.message;
    }
  });
  $('logoutBtn').onclick = async () => {
    try { await api('/api/logout', {}); } catch { /* ignore */ }
    storage.del('token');
    account = null;
    closeModal('nameModal');
    renderProfile();
    reconnect();
    toast('로그아웃했어요');
  };
  async function loadAccount() {
    if (!storage.get('token')) return;
    try { account = (await api('/api/me')).user; } catch (e) { if (e.status === 401) storage.del('token'); }
    renderProfile();
  }

  // ---------- 명예의 전당 ----------
  async function loadLeaderboard() {
    try {
      const list = await api('/api/leaderboard');
      $('leaderboard').innerHTML = list.length
        ? list.map((u) => `<li><span class="lv">Lv.${u.level}</span><span class="lname">${esc(u.nickname)}</span><span class="lmeta">${u.xp} XP · ${u.wins}승</span></li>`).join('')
        : '<li class="empty">아직 기록이 없어요. 로그인하고 첫 기록을 남겨보세요!</li>';
    } catch { /* ignore */ }
  }

  // ---------- 방 만들기 / 참가 ----------
  $('openCreateBtn').onclick = () => openModal('createModal');
  $('openJoinBtn').onclick = () => { $('codeInput').value = ''; openModal('joinModal', 'codeInput'); };
  $('createBtn').onclick = () => {
    closeModal('createModal');
    socket.emit('createRoom', {
      name: myName(),
      settings: {
        rounds: $('setRounds').value, drawTime: $('setTime').value,
        category: $('setCategory').value, isPublic: $('setPublic').checked,
      },
    });
  };
  function join(code) {
    code = String(code || '').trim().toUpperCase();
    if (code.length !== 5) { toast('5자리 방 코드를 입력하세요'); return; }
    closeModal('joinModal');
    socket.emit('joinRoom', { code, name: myName() });
  }
  $('joinBtn').onclick = () => join($('codeInput').value);
  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') join($('codeInput').value); });

  socket.on('roomList', (list) => {
    const ul = $('roomList');
    if (!list.length) {
      ul.innerHTML = '<li class="empty">열린 방이 없어요. 먼저 만들어 보세요!</li>';
      return;
    }
    ul.innerHTML = list.map((r) => `
      <li>
        <div>
          <div><span class="code">${esc(r.code)}</span> · ${esc(r.host)}님의 방</div>
          <div class="meta">${r.count}/${r.max}명 · ${esc(r.category)}
            <span class="badge ${r.state === 'lobby' ? '' : 'playing'}">${r.state === 'lobby' ? '대기중' : '게임중'}</span></div>
        </div>
        <button class="btn small" data-code="${esc(r.code)}" ${r.count >= r.max ? 'disabled' : ''}>입장</button>
      </li>`).join('');
  });
  $('roomList').addEventListener('click', (e) => {
    const code = e.target.dataset?.code;
    if (code) join(code);
  });

  socket.on('errorMsg', toast);

  socket.on('joined', ({ code, me: id }) => {
    me = id;
    lastResult = null; lastRanking = null; lastXp = null; gallery = [];
    $('chatLog').innerHTML = '';
    clearCanvas();
    history.replaceState(null, '', `?room=${code}`);
    show('game');
  });

  $('leaveBtn').onclick = () => {
    socket.emit('leaveRoom');
    state = null;
    history.replaceState(null, '', location.pathname);
    show('home');
  };

  socket.on('disconnect', () => {
    if (state) toast('서버 연결이 끊겼어요. 다시 입장해 주세요.');
    state = null;
    show('home');
  });

  // ---------- 초대 ----------
  // localhost로 열었으면 휴대폰이 접속할 수 있게 PC의 사설 IPv4 주소로 링크 생성
  let inviteOrigin = location.origin;
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    fetch('/api/lan-ip').then((r) => r.json()).then(({ ip }) => {
      if (ip) inviteOrigin = `${location.protocol}//${ip}${location.port ? `:${location.port}` : ''}`;
    }).catch(() => {});
  }
  $('inviteBtn').onclick = () => {
    if (!state) return;
    const link = `${inviteOrigin}${location.pathname}?room=${state.code}`;
    $('inviteLink').value = link;
    $('inviteCode').textContent = state.code;
    $('qr').innerHTML = '';
    if (window.QRCode) new QRCode($('qr'), { text: link, width: 180, height: 180 });
    openModal('inviteModal');
  };
  $('copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText($('inviteLink').value); toast('링크를 복사했어요'); }
    catch { $('inviteLink').select(); toast('링크를 길게 눌러 복사하세요'); }
  };

  // ---------- 채팅 ----------
  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    socket.emit('chat', text);
    $('chatInput').value = '';
  });
  socket.on('chat', (m) => {
    const li = document.createElement('li');
    li.className = m.kind;
    if (m.name) {
      const b = document.createElement('b');
      b.textContent = m.name;
      b.style.color = colorFor(m.name);
      li.appendChild(b);
    }
    li.appendChild(document.createTextNode(m.text));
    const log = $('chatLog');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.appendChild(li);
    while (log.children.length > 200) log.firstChild.remove();
    if (atBottom || m.name === undefined) log.scrollTop = log.scrollHeight;
    if (m.kind === 'user' || m.kind === 'guessed') Sound.play('chat');
    if (m.kind === 'join') Sound.play('join');
  });

  // ---------- 리액션 & 파티클 ----------
  const REACTIONS = ['😂', '👍', '🔥', '😮', '❤️', '🤔'];
  $('reactions').innerHTML = REACTIONS.map((e) => `<button type="button" data-emoji="${e}" aria-label="${e}">${e}</button>`).join('');
  $('reactions').onclick = (e) => {
    const b = e.target.closest('[data-emoji]');
    if (b) socket.emit('react', b.dataset.emoji);
  };
  function playerRect(id) {
    const li = document.querySelector(`#playerList li[data-id="${CSS.escape(id)}"]`);
    if (!li) return null;
    const r = li.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) return null;
    return { li, r };
  }
  function spawnParticles(x, y, emoji, count = 6) {
    const layer = $('fxLayer');
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'particle';
      el.textContent = emoji;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      layer.appendChild(el);
      const dx = 20 + Math.random() * 90;
      const dy = -(50 + Math.random() * 110);
      const rot = (Math.random() - 0.5) * 80;
      const scale = 0.7 + Math.random() * 0.8;
      el.animate([
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.3}px), calc(-50% + ${dy * 0.3}px)) scale(${scale})`, opacity: 1, offset: 0.2 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot}deg) scale(${scale * 0.8})`, opacity: 0 },
      ], { duration: 900 + Math.random() * 600, delay: i * 40, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' })
        .onfinish = () => el.remove();
    }
  }
  socket.on('react', ({ id, emoji }) => {
    const pr = playerRect(id);
    if (pr) spawnParticles(pr.r.right - 24, pr.r.top + pr.r.height / 2, emoji);
    else { // 플레이어 목록이 화면 밖이면 리액션 바 위에서
      const r = $('reactions').getBoundingClientRect();
      spawnParticles(r.left + r.width / 2, r.top, emoji);
    }
    Sound.play('pop');
  });

  // ---------- 정답 / 종료 이펙트 ----------
  function confettiAt(x, y, opts = {}) {
    if (!window.confetti) return;
    window.confetti({ particleCount: 60, spread: 70, startVelocity: 35, origin: { x: x / innerWidth, y: y / innerHeight }, zIndex: 40, ...opts });
  }
  socket.on('correct', ({ id }) => {
    const pr = playerRect(id);
    if (pr) {
      pr.li.classList.remove('pulse'); void pr.li.offsetWidth; pr.li.classList.add('pulse');
    }
    if (id === me) {
      Sound.play('correct');
      confettiAt(innerWidth / 2, innerHeight * 0.6, { particleCount: 140, spread: 100, startVelocity: 45 });
    } else {
      Sound.play('otherCorrect');
      if (pr) confettiAt(pr.r.left + pr.r.width / 2, pr.r.top + pr.r.height / 2, { particleCount: 35, spread: 50, startVelocity: 25 });
    }
  });
  function celebrate() {
    if (!window.confetti) return;
    const end = Date.now() + 1500;
    (function frame() {
      window.confetti({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, zIndex: 40 });
      window.confetti({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, zIndex: 40 });
      if (Date.now() < end) requestAnimationFrame(frame);
    })();
  }

  // ---------- 캔버스 ----------
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height;
  const COLORS = ['#000000', '#7f7f7f', '#ffffff', '#e53935', '#ff9800', '#fdd835', '#43a047', '#1e88e5', '#3949ab', '#8e24aa', '#ec407a', '#795548'];
  const SIZES = [3, 7, 14, 28];
  const SHAPE_ICONS = { line: '╱', rect: '▭', circle: '◯', frect: '■', fcircle: '●' };
  let color = '#000000', size = 7, tool = 'pen', shapeKind = 'rect', toolBeforePick = 'pen';

  function clearCanvas() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
  }
  function drawSeg(op) {
    ctx.strokeStyle = op.c;
    ctx.lineWidth = op.w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(op.x0 * W, op.y0 * H);
    ctx.lineTo(op.x1 * W, op.y1 * H);
    ctx.stroke();
  }
  function drawShape(op) {
    const x0 = op.x0 * W, y0 = op.y0 * H, x1 = op.x1 * W, y1 = op.y1 * H;
    ctx.strokeStyle = op.c; ctx.fillStyle = op.c; ctx.lineWidth = op.w;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (op.k === 'line') { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); return; }
    const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    if (op.k === 'rect' || op.k === 'frect') ctx.rect(x, y, w, h);
    else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    if (op.k === 'frect' || op.k === 'fcircle') ctx.fill(); else ctx.stroke();
  }
  // 페인트 통: 클릭한 지점과 비슷한 색으로 이어진 영역을 채움 (모든 클라이언트에서 동일하게 실행)
  function floodFill(op) {
    const sx = Math.min(W - 1, Math.floor(op.x * W));
    const sy = Math.min(H - 1, Math.floor(op.y * H));
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const fr = parseInt(op.c.slice(1, 3), 16), fg = parseInt(op.c.slice(3, 5), 16), fb = parseInt(op.c.slice(5, 7), 16);
    const s = (sy * W + sx) * 4;
    const tr = d[s], tg = d[s + 1], tb = d[s + 2];
    if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) < 10) return;
    const TOL = 120;
    const seen = new Uint8Array(W * H);
    const stack = [sy * W + sx];
    seen[sy * W + sx] = 1;
    while (stack.length) {
      const p = stack.pop();
      const i = p * 4;
      d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = 255;
      const x = p % W, y = (p / W) | 0;
      const nbrs = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
      for (const n of nbrs) {
        if (n < 0 || seen[n]) continue;
        seen[n] = 1;
        const j = n * 4;
        if (Math.abs(d[j] - tr) + Math.abs(d[j + 1] - tg) + Math.abs(d[j + 2] - tb) <= TOL) stack.push(n);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  function drawOp(op) {
    if (op.t === 'fill') floodFill(op);
    else if (op.t === 'shape') drawShape(op);
    else drawSeg(op);
  }
  clearCanvas();

  // 툴바
  $('colors').innerHTML = COLORS.map((c) => `<button class="swatch" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('');
  $('sizes').innerHTML = SIZES.map((s) => `<button class="size" data-size="${s}" aria-label="굵기 ${s}"><i style="width:${Math.min(22, s)}px;height:${Math.min(22, s)}px"></i></button>`).join('');
  function setColor(c) {
    color = c.toLowerCase();
    if (tool === 'eraser' || tool === 'pick') tool = 'pen';
    refreshTools();
  }
  function refreshTools() {
    document.querySelectorAll('.swatch').forEach((el) => el.classList.toggle('active', tool !== 'eraser' && el.dataset.color === color));
    document.querySelectorAll('.size').forEach((el) => el.classList.toggle('active', +el.dataset.size === size));
    $('penBtn').classList.toggle('active', tool === 'pen');
    $('fillBtn').classList.toggle('active', tool === 'fill');
    $('pickBtn').classList.toggle('active', tool === 'pick');
    $('shapeBtn').classList.toggle('active', tool === 'shape');
    $('eraserBtn').classList.toggle('active', tool === 'eraser');
    document.querySelectorAll('[data-shape]').forEach((el) => el.classList.toggle('active', el.dataset.shape === shapeKind));
    $('shapeIcon').textContent = SHAPE_ICONS[shapeKind];
    $('currentColor').style.background = color;
    $('colorPicker').value = color;
    canvas.classList.toggle('fill-mode', tool === 'fill' || tool === 'pick');
  }
  $('colors').onclick = (e) => { if (e.target.dataset.color) setColor(e.target.dataset.color); };
  $('colorPicker').addEventListener('input', (e) => setColor(e.target.value));
  $('sizes').onclick = (e) => {
    const b = e.target.closest('.size');
    if (!b) return;
    size = +b.dataset.size;
    if (tool === 'fill' || tool === 'pick') tool = 'pen';
    refreshTools();
  };
  $('penBtn').onclick = () => { tool = 'pen'; refreshTools(); };
  $('fillBtn').onclick = () => { tool = 'fill'; refreshTools(); };
  $('pickBtn').onclick = () => { if (tool !== 'pick') toolBeforePick = tool === 'eraser' ? 'pen' : tool; tool = 'pick'; refreshTools(); };
  $('eraserBtn').onclick = () => { tool = 'eraser'; refreshTools(); };
  $('undoBtn').onclick = () => socket.emit('undo');
  $('clearBtn').onclick = () => socket.emit('clearCanvas');

  // 도형 팝오버
  function closeShapePopover() {
    $('shapePopover').classList.add('hidden');
    $('shapeBtn').setAttribute('aria-expanded', 'false');
  }
  $('shapeBtn').onclick = (e) => {
    e.stopPropagation();
    const open = $('shapePopover').classList.toggle('hidden') === false;
    $('shapeBtn').setAttribute('aria-expanded', String(open));
  };
  $('shapePopover').onclick = (e) => {
    const b = e.target.closest('[data-shape]');
    if (!b) return;
    shapeKind = b.dataset.shape;
    tool = 'shape';
    closeShapePopover();
    refreshTools();
  };
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.popover-anchor')) closeShapePopover();
  });
  refreshTools();

  const canDraw = () => state && state.state === 'drawing' && state.drawerId === me;
  let drawing = false, last = null, sid = null, strokeCount = 0;
  let shapeStart = null, shapeSnapshot = null;

  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  }
  const shapeOp = (a, b) => ({ t: 'shape', k: shapeKind, sid, x0: a.x, y0: a.y, x1: b.x, y1: b.y, c: color, w: size });

  canvas.addEventListener('pointerdown', (e) => {
    if (!canDraw()) return;
    e.preventDefault();
    const p = pos(e);
    sid = `${me.slice(0, 6)}-${strokeCount++}`;
    if (tool === 'pick') { // 스포이드
      const px = ctx.getImageData(Math.min(W - 1, Math.floor(p.x * W)), Math.min(H - 1, Math.floor(p.y * H)), 1, 1).data;
      const hex = `#${[px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      tool = toolBeforePick;
      setColor(hex);
      toast(`색을 가져왔어요 ${hex}`);
      return;
    }
    if (tool === 'fill') {
      const op = { t: 'fill', sid, x: p.x, y: p.y, c: color };
      floodFill(op);
      socket.emit('draw', op);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    drawing = true;
    if (tool === 'shape') {
      shapeStart = p;
      shapeSnapshot = ctx.getImageData(0, 0, W, H);
      return;
    }
    last = p;
    emitSeg(last, { x: last.x + 0.0001, y: last.y + 0.0001 }); // 점 찍기
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pos(e);
    if (tool === 'shape') { // 미리보기
      if (!shapeSnapshot) return;
      ctx.putImageData(shapeSnapshot, 0, 0);
      drawShape(shapeOp(shapeStart, p));
      return;
    }
    if (Math.hypot((p.x - last.x) * W, (p.y - last.y) * H) < 2) return;
    emitSeg(last, p);
    last = p;
  });
  function stop(e) {
    if (drawing && tool === 'shape' && shapeSnapshot) {
      ctx.putImageData(shapeSnapshot, 0, 0);
      const p = pos(e);
      if (canDraw() && Math.hypot((p.x - shapeStart.x) * W, (p.y - shapeStart.y) * H) > 3) {
        const op = shapeOp(shapeStart, p);
        drawShape(op);
        socket.emit('draw', op);
      }
    }
    drawing = false; last = null; shapeSnapshot = null; shapeStart = null;
  }
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);

  function emitSeg(a, b) {
    const eraser = tool === 'eraser';
    const op = { sid, x0: a.x, y0: a.y, x1: b.x, y1: b.y, c: eraser ? '#ffffff' : color, w: eraser ? size * 2 : size };
    drawSeg(op);
    socket.emit('draw', op);
  }

  socket.on('draw', drawOp);
  socket.on('clear', () => { drawing = false; shapeSnapshot = null; clearCanvas(); });
  socket.on('replay', (ops) => { clearCanvas(); ops.forEach(drawOp); });

  // ---------- 갤러리 ----------
  function openGallery() {
    $('galleryGrid').innerHTML = gallery.length
      ? gallery.map((g, i) => `
        <button class="gallery-item" data-i="${i}">
          <img src="${g.img}" alt="${esc(g.word)}" />
          <div><b>${esc(g.word)}</b><span class="by">✏️ ${esc(g.drawer)} · ${g.guessed}명 정답</span></div>
        </button>`).join('')
      : '<p class="gallery-empty">저장된 그림이 없어요.</p>';
    openModal('galleryModal');
  }
  $('galleryGrid').onclick = (e) => {
    const item = e.target.closest('.gallery-item');
    if (!item) return;
    const g = gallery[+item.dataset.i];
    $('viewerImg').src = g.img;
    $('viewerCaption').textContent = `「${g.word}」 by ${g.drawer}`;
    $('viewerDownload').href = g.img;
    $('viewerDownload').download = `그려봐_${g.word}_${g.drawer}.png`;
    openModal('viewerModal');
  };

  // ---------- 게임 이벤트 ----------
  socket.on('gameStarted', () => { gallery = []; lastXp = null; });
  socket.on('chooseWord', (list) => { choices = list; customOpen = false; Sound.play('myTurn'); render(); });
  socket.on('turnStart', () => Sound.play('turnStart'));
  socket.on('turnResult', (r) => {
    lastResult = r;
    if (r.word) gallery.push({ img: canvas.toDataURL('image/png'), word: r.word, drawer: r.drawer || '?', guessed: r.guessed });
    if (r.reason === 'timeout') Sound.play('timeUp');
  });
  socket.on('gameOver', ({ ranking, aborted }) => {
    lastRanking = ranking;
    if (!aborted) {
      Sound.play('fanfare');
      celebrate();
      if (gallery.length) setTimeout(() => { if (state && state.state === 'lobby') openGallery(); }, 2500);
    }
  });
  socket.on('xpGained', (x) => {
    lastXp = x;
    account = x.user;
    renderProfile();
    if (x.leveledUp) {
      setTimeout(() => { Sound.play('levelUp'); toast(`🎉 레벨 업! Lv.${x.user.level}`); }, 1200);
    }
    render();
  });
  socket.on('youGuessed', () => toast('정답! 🎉'));

  socket.on('state', (s) => {
    const prev = state;
    state = s;
    clockOffset = s.now - Date.now();
    if (s.state === 'lobby' && prev && prev.state !== 'lobby') clearCanvas();
    if (s.state !== 'choosing') { choices = []; customOpen = false; }
    if (s.state === 'drawing') lastResult = null;
    if (s.state !== 'lobby') { lastRanking = null; }
    render();
  });

  // ---------- 렌더링 ----------
  function render() {
    if (!state) return;
    const s = state;
    const amDrawer = s.drawerId === me;
    const amHost = s.hostId === me;

    $('roomCodeLabel').textContent = s.code;
    $('roundLabel').textContent = s.state === 'lobby'
      ? '대기실'
      : `라운드 ${s.round}/${s.totalRounds} · 턴 ${Math.min(s.turn, s.turnsInRound)}/${s.turnsInRound}`;

    const wd = $('wordDisplay');
    if (s.state === 'drawing' || s.state === 'roundEnd') {
      if (s.word) {
        wd.innerHTML = `${esc(s.word)}${amDrawer && s.state === 'drawing' ? '<span class="len">(내 제시어)</span>' : ''}`;
      } else if (s.mask) {
        const n = s.mask.filter((c) => c !== ' ').length;
        wd.innerHTML = `${esc(s.mask.join(''))}<span class="len">${n}글자${s.customWord ? ' ✍️' : ''}</span>`;
      }
    } else {
      wd.textContent = '';
    }

    const sorted = [...s.players].sort((a, b) => b.score - a.score);
    $('playerList').innerHTML = sorted.map((p, i) => `
      <li data-id="${esc(p.id)}" class="${p.id === me ? 'me' : ''} ${p.guessed ? 'guessed' : ''} ${p.isDrawer ? 'drawer' : ''}">
        <span class="rank">${s.state === 'lobby' ? '' : i + 1}</span>
        <span class="avatar" style="background:${colorFor(p.name)}">${esc([...p.name][0] || '?')}</span>
        <div class="pinfo">
          <div class="pname">${p.member ? `<span class="lv">Lv.${p.level}</span>` : ''}${esc(p.name)}${p.id === me ? ' (나)' : ''}</div>
          <div class="pscore">${p.score}점 ${p.isHost ? '👑' : ''} ${p.isDrawer ? '✏️' : ''} ${p.guessed ? '✅' : ''}</div>
        </div>
      </li>`).join('');

    $('toolbar').classList.toggle('hidden', !(amDrawer && s.state === 'drawing'));
    if (!(amDrawer && s.state === 'drawing')) closeShapePopover();
    canvas.classList.toggle('can-draw', canDraw());
    $('chatInput').placeholder = s.state === 'drawing' && !amDrawer ? '정답을 입력하세요' : '채팅을 입력하세요';

    renderOverlay(amDrawer, amHost);
    startTimer();
  }

  function renderOverlay(amDrawer, amHost) {
    const s = state;
    const ov = $('overlay');
    const box = $('overlayContent');
    let html = '';

    if (s.state === 'lobby') {
      let resultHtml = '';
      if (lastRanking) {
        let xpHtml = '';
        if (lastXp) {
          xpHtml = `<div class="xp-result ${lastXp.leveledUp ? 'up' : ''}">+${lastXp.gained} XP
            ${lastXp.leveledUp ? ` · 🎉 레벨 업! Lv.${lastXp.before} → Lv.${lastXp.user.level}` : ` · Lv.${lastXp.user.level} (${Math.round(lastXp.user.progress * 100)}%)`}</div>`;
        } else if (!account) {
          xpHtml = '<p class="small">💡 로그인하면 점수가 XP로 쌓여 레벨이 올라가요</p>';
        }
        resultHtml = `
          <h2>🏆 최종 순위</h2>
          <ul class="result-list">${lastRanking.map((r, i) => `<li><span>${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} ${esc(r.name)}</span><b>${r.score}점</b></li>`).join('')}</ul>
          ${xpHtml}
          ${gallery.length ? `<div class="choices" style="margin:10px 0"><button class="btn" data-action="gallery">🖼️ 그림 모아보기 (${gallery.length})</button></div>` : ''}
          <hr style="border:none;border-top:2px dashed var(--line);margin:16px 0" />`;
      }
      if (amHost) {
        const opt = (vals, cur, fmt = (v) => v) => vals.map((v) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${fmt(v)}</option>`).join('');
        html = `${resultHtml}
          <h2>${lastRanking ? '한 판 더?' : '대기실'}</h2>
          <p>${s.players.length}/6명 접속 중 · 2명 이상이면 시작할 수 있어요</p>
          <div class="lobby-settings">
            <label class="field"><span>라운드</span><select data-set="rounds">${opt([1, 2, 3, 5], s.settings.rounds)}</select></label>
            <label class="field"><span>제한시간</span><select data-set="drawTime">${opt([30, 60, 80, 100], s.settings.drawTime, (v) => `${v}초`)}</select></label>
            <label class="field"><span>주제</span><select data-set="category">${opt(['전체', '일반', '동물', '음식', '클라우드'], s.settings.category)}</select></label>
          </div>
          <div class="choices">
            <button class="btn" data-action="invite">친구 초대</button>
            <button class="btn primary" data-action="start" ${s.players.length < 2 ? 'disabled' : ''}>게임 시작</button>
          </div>`;
      } else {
        html = `${resultHtml}
          <h2>대기실</h2>
          <p>방장이 게임을 시작하길 기다리는 중...<br/>${s.players.length}/6명 접속 중 · ${s.settings.rounds}라운드 · ${s.settings.drawTime}초 · ${esc(s.settings.category)}</p>
          <div class="choices"><button class="btn" data-action="invite">친구 초대</button></div>`;
      }
    } else if (s.state === 'choosing') {
      const drawer = s.players.find((p) => p.id === s.drawerId);
      if (amDrawer && choices.length) {
        html = `<h2>제시어를 고르세요</h2><p>15초 안에 고르지 않으면 자동 선택돼요</p>
          <div class="choices">
            ${choices.map((w) => `<button class="btn primary" data-word="${esc(w)}">${esc(w)}</button>`).join('')}
            ${customOpen ? '' : '<button class="btn dashed" data-action="custom">✍️ 직접 지정</button>'}
          </div>
          ${customOpen ? `<form class="custom-word" data-form="custom">
            <input id="customWordInput" maxlength="12" placeholder="그릴 제시어 입력 (12자)" autocomplete="off" />
            <button class="btn primary">결정</button>
          </form>` : ''}`;
      } else {
        html = `<h2>✏️ ${esc(drawer?.name ?? '')}</h2><p>제시어를 고르는 중...</p>`;
      }
    } else if (s.state === 'roundEnd') {
      const r = lastResult;
      html = `<p>정답은</p><div class="answer-big">${esc(r?.word ?? s.word ?? '-')}</div>
        ${r ? `<ul class="result-list">${[...r.scores].sort((a, b) => b.gained - a.gained || b.score - a.score)
          .map((p) => `<li><span>${esc(p.name)}</span><span>${p.gained ? `<span class="gain">+${p.gained}</span> · ` : ''}${p.score}점</span></li>`).join('')}</ul>` : ''}`;
    }

    if (html) {
      // 직접 입력 중이던 내용은 다시 그려도 유지
      const prevInput = $('customWordInput');
      const keep = prevInput ? { value: prevInput.value, focused: document.activeElement === prevInput } : null;
      box.innerHTML = html;
      const input = $('customWordInput');
      if (input && keep) { input.value = keep.value; if (keep.focused) input.focus(); }
      ov.classList.add('show');
    } else {
      ov.classList.remove('show');
    }
  }

  $('overlayContent').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.word) socket.emit('chooseWord', t.dataset.word);
    if (t.dataset.action === 'start') socket.emit('startGame');
    if (t.dataset.action === 'invite') $('inviteBtn').click();
    if (t.dataset.action === 'gallery') openGallery();
    if (t.dataset.action === 'custom') {
      customOpen = true;
      render();
      $('customWordInput')?.focus();
    }
  });
  $('overlayContent').addEventListener('submit', (e) => {
    if (e.target.dataset.form !== 'custom') return;
    e.preventDefault();
    const word = $('customWordInput').value.trim();
    if (!word) { toast('제시어를 입력하세요'); return; }
    socket.emit('chooseWord', { custom: word });
  });
  $('overlayContent').addEventListener('change', (e) => {
    const key = e.target.dataset.set;
    if (key) socket.emit('updateSettings', { [key]: e.target.value });
  });

  function startTimer() {
    clearInterval(timerHandle);
    const el = $('timer');
    if (!state || !state.endsAt || state.state === 'lobby') { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const tick = () => {
      const left = Math.max(0, Math.ceil((state.endsAt - (Date.now() + clockOffset)) / 1000));
      el.textContent = left;
      const warn = state.state === 'drawing' && left <= 10;
      el.classList.toggle('warn', warn);
      if (state.state === 'drawing' && left <= 5 && left > 0 && left !== lastTickSec) Sound.play('tick', left <= 3);
      lastTickSec = left;
      if (left <= 0) clearInterval(timerHandle);
    };
    tick();
    timerHandle = setInterval(tick, 250);
  }

  // ---------- 시작 ----------
  renderProfile();
  loadAccount();
  loadLeaderboard();
  const params = new URLSearchParams(location.search);
  if (params.get('room')) {
    $('codeInput').value = params.get('room').toUpperCase().slice(0, 5);
    openModal('joinModal');
  }
})();
