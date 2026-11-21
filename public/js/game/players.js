// 플레이어 목록 (점수순)
import { $, esc, avatarHTML } from '../core/dom.js';
import { store, on } from '../core/store.js';

function render() {
  const s = store.room;
  if (!s) return;
  const sorted = [...s.players].sort((a, b) => b.score - a.score);
  $('playerList').innerHTML = sorted.map((p, i) => `
    <li data-id="${esc(p.id)}" class="${p.id === store.me ? 'me' : ''} ${p.guessed ? 'guessed' : ''} ${p.isDrawer ? 'drawer' : ''}">
      <span class="rank">${s.state === 'lobby' ? '' : i + 1}</span>
      ${avatarHTML(p.name)}
      <div class="pinfo">
        <div class="pname">${p.member ? `<span class="lv">Lv.${p.level}</span>` : ''}${esc(p.name)}${p.id === store.me ? ' (나)' : ''}</div>
        <div class="pscore">${p.score}점 ${p.isHost ? '👑' : ''} ${p.isDrawer ? '✏️' : ''} ${p.guessed ? '✅' : ''}</div>
      </div>
    </li>`).join('');
}

/** 플레이어 카드의 화면 위치 (이펙트 위치 계산용). 화면 밖이면 null */
export function playerRect(id) {
  const li = document.querySelector(`#playerList li[data-id="${CSS.escape(id)}"]`);
  if (!li) return null;
  const r = li.getBoundingClientRect();
  if (!r.width || r.bottom < 0 || r.top > innerHeight) return null;
  return { li, r };
}

export function initPlayers() {
  on('render', render);
}
