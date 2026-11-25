// 상단 바: 라운드/턴, 제시어(또는 빈칸), 타이머
import { $, esc } from '../core/dom.js';
import { store, on, amDrawer } from '../core/store.js';
import { Sound } from '../core/sound.js';

let timerHandle = null;
let lastTickSec = null;

function renderLabels() {
  const s = store.room;
  if (!s) return;
  $('roomCodeLabel').textContent = s.code;
  $('roundLabel').textContent = s.state === 'lobby'
    ? '대기실'
    : `라운드 ${s.round}/${s.totalRounds} · 턴 ${Math.min(s.turn, s.turnsInRound)}/${s.turnsInRound}`;

  // 주제: 대기실/제시어 고르는 중엔 방 설정, 그리는 중엔 실제 제시어의 주제
  const chip = $('topicChip');
  chip.classList.toggle('hidden', !s.topic);
  chip.textContent = s.topic === '직접 지정' ? '✍️ 직접 지정' : `🏷️ ${s.topic}`;
  chip.title = s.state === 'drawing' || s.state === 'roundEnd' ? '이번 제시어의 주제' : '방 주제 설정';

  const wd = $('wordDisplay');
  if (s.state !== 'drawing' && s.state !== 'roundEnd') { wd.textContent = ''; return; }
  if (s.word) {
    wd.innerHTML = `${esc(s.word)}${amDrawer() && s.state === 'drawing' ? '<span class="len">(내 제시어)</span>' : ''}`;
  } else if (s.mask) {
    const n = s.mask.filter((c) => c !== ' ').length;
    wd.innerHTML = `${esc(s.mask.join(''))}<span class="len">${n}글자${s.customWord ? ' ✍️' : ''}</span>`;
  }
}

function startTimer() {
  clearInterval(timerHandle);
  const el = $('timer');
  const s = store.room;
  if (!s || !s.endsAt || s.state === 'lobby') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const tick = () => {
    const room = store.room;
    if (!room) return clearInterval(timerHandle);
    if (room.pausedLeft != null) { // ✨ AI 생성 중: 시간 멈춤
      el.textContent = `⏸ ${Math.ceil(room.pausedLeft / 1000)}`;
      el.classList.remove('warn');
      el.title = 'AI가 그림을 만드는 동안 시간이 멈춰요';
      return;
    }
    el.title = '';
    const left = Math.max(0, Math.ceil((room.endsAt - (Date.now() + store.clockOffset)) / 1000));
    el.textContent = left;
    el.classList.toggle('warn', room.state === 'drawing' && left <= 10);
    if (room.state === 'drawing' && left <= 5 && left > 0 && left !== lastTickSec) Sound.play('tick', left <= 3);
    lastTickSec = left;
    if (left <= 0) clearInterval(timerHandle);
  };
  tick();
  timerHandle = setInterval(tick, 250);
}

export function initTopbar() {
  on('render', () => { renderLabels(); startTimer(); });
}
