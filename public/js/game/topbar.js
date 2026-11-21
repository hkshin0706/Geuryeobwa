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
