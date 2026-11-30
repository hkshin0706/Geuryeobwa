// 캔버스 위 오버레이: 대기실(설정/결과) · 제시어 선택 · 턴 결과
import { $, esc, toast } from '../core/dom.js';
import { store, on, emit, amDrawer } from '../core/store.js';
import { socket } from '../core/socket.js';
import { timeSliderHTML, formatTime } from '../core/timeSlider.js';
import { CATEGORIES } from '../core/topics.js';

const MEDALS = ['🥇', '🥈', '🥉'];
const options = (vals, cur, fmt = (v) => v) =>
  vals.map((v) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${fmt(v)}</option>`).join('');

// ---------- 대기실 ----------
function xpHTML() {
  const x = store.lastXp;
  if (x) {
    return `<div class="xp-result ${x.leveledUp ? 'up' : ''}">+${x.gained} XP ·
      ${x.leveledUp ? `🎉 레벨 업! Lv.${x.before} → Lv.${x.user.level}` : `Lv.${x.user.level} (${Math.round(x.user.progress * 100)}%)`}</div>`;
  }
  return store.account ? '' : '<p class="small">💡 로그인하면 점수가 XP로 쌓여 레벨이 올라가요</p>';
}

function resultHTML() {
  if (!store.lastRanking) return '';
  return `
    <h2>🏆 최종 순위</h2>
    <ul class="result-list">${store.lastRanking.map((r, i) => `<li><span>${MEDALS[i] || `${i + 1}.`} ${esc(r.name)}</span><b>${r.score}점</b></li>`).join('')}</ul>
    ${xpHTML()}
    ${store.gallery.length ? `<div class="choices" style="margin:10px 0"><button class="btn" data-action="gallery">🖼️ 그림 모아보기 (${store.gallery.length})</button></div>` : ''}
    <hr class="dashed" />`;
}

/** 방 제목 (없으면 "방장님의 방") */
const roomTitle = (s) => s.title || `${s.players.find((p) => p.id === s.hostId)?.name ?? ''}님의 방`;

function lobbyHTML() {
  const s = store.room;
  const head = resultHTML();
  if (s.hostId === store.me) {
    return `${head}
      <h2>${store.lastRanking ? '한 판 더?' : esc(roomTitle(s))}</h2>
      <p>${s.players.length}/6명 접속 중 · 2명 이상이면 시작할 수 있어요</p>
      <div class="lobby-settings">
        <label class="field"><span>라운드</span><select data-set="rounds">${options([1, 2, 3, 5], s.settings.rounds)}</select></label>
        <label class="field"><span>제한시간</span>${timeSliderHTML('data-set="drawTime"', s.settings.drawTime)}</label>
        <label class="field"><span>주제</span><select data-set="category">${options(CATEGORIES, s.settings.category)}</select></label>
      </div>
      <div class="choices">
        <button class="btn" data-action="invite">친구 초대</button>
        <button class="btn primary" data-action="start" ${s.players.length < 2 ? 'disabled' : ''}>게임 시작</button>
      </div>`;
  }
  return `${head}
    <h2>${esc(roomTitle(s))}</h2>
    <p>방장이 게임을 시작하길 기다리는 중...<br/>${s.players.length}/6명 접속 중 · ${s.settings.rounds}라운드 · ${formatTime(s.settings.drawTime)} · ${esc(s.settings.category)}</p>
    <div class="choices"><button class="btn" data-action="invite">친구 초대</button></div>`;
}

// ---------- 제시어 선택 ----------
function choosingHTML() {
  const s = store.room;
  if (!amDrawer() || !store.choices.length) {
    const drawer = s.players.find((p) => p.id === s.drawerId);
    return `<h2>✏️ ${esc(drawer?.name ?? '')}</h2><p>제시어를 고르는 중...</p>`;
  }
  return `<h2>제시어를 고르세요</h2><p>15초 안에 고르지 않으면 자동 선택돼요</p>
    <div class="choices">
      ${store.choices.map((w) => `<button class="btn primary" data-word="${esc(w)}">${esc(w)}</button>`).join('')}
      ${store.customOpen ? '' : '<button class="btn dashed" data-action="custom">✍️ 직접 지정</button>'}
    </div>
    ${store.customOpen ? `<form class="custom-word" data-form="custom">
      <input id="customWordInput" maxlength="12" placeholder="그릴 제시어 입력 (12자)" autocomplete="off" />
      <button class="btn primary">결정</button>
    </form>` : ''}`;
}

// ---------- 턴 결과 ----------
function roundEndHTML() {
  const r = store.lastResult;
  const rows = r ? [...r.scores].sort((a, b) => b.gained - a.gained || b.score - a.score)
    .map((p) => `<li><span>${esc(p.name)}</span><span>${p.gained ? `<span class="gain">+${p.gained}</span> · ` : ''}${p.score}점</span></li>`).join('') : '';
  return `<p>정답은</p><div class="answer-big">${esc(r?.word ?? store.room.word ?? '-')}</div>
    ${r?.aiPrompt ? `<p class="ai-prompt-reveal">✨ AI에 쓴 설명: “${esc(r.aiPrompt)}”</p>` : ''}
    ${rows ? `<ul class="result-list">${rows}</ul>` : ''}`;
}

const VIEWS = { lobby: lobbyHTML, choosing: choosingHTML, roundEnd: roundEndHTML };

function render() {
  if (!store.room) return;
  const view = VIEWS[store.room.state];
  const ov = $('overlay');
  if (!view) { ov.classList.remove('show'); return; }

  // 직접 입력 중이던 내용은 다시 그려도 유지
  const prev = $('customWordInput');
  const keep = prev ? { value: prev.value, focused: document.activeElement === prev } : null;
  $('overlayContent').innerHTML = view();
  const input = $('customWordInput');
  if (input && keep) { input.value = keep.value; if (keep.focused) input.focus(); }
  ov.classList.add('show');
}

export function initOverlay() {
  const box = $('overlayContent');
  box.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.word) socket.emit('chooseWord', t.dataset.word);
    const action = t.dataset.action;
    if (action === 'start') socket.emit('startGame');
    if (action === 'invite') emit('openInvite');
    if (action === 'gallery') emit('openGallery');
    if (action === 'custom') { store.customOpen = true; render(); $('customWordInput')?.focus(); }
  });
  box.addEventListener('submit', (e) => {
    if (e.target.dataset.form !== 'custom') return;
    e.preventDefault();
    const word = $('customWordInput').value.trim();
    if (!word) { toast('제시어를 입력하세요'); return; }
    socket.emit('chooseWord', { custom: word });
  });
  box.addEventListener('change', (e) => {
    const key = e.target.dataset.set;
    if (key) socket.emit('updateSettings', { [key]: e.target.value });
  });
  on('render', render);
}
