// 이모지 리액션: 누르면 누른 사람 카드 옆에서 파티클
import { $, mount } from '../core/dom.js';
import { socket } from '../core/socket.js';
import { Sound } from '../core/sound.js';
import { playerRect } from './players.js';
import { spawnParticles } from './effects.js';

const REACTIONS = ['😂', '👍', '🔥', '😮', '❤️', '🤔'];

export function initReactions() {
  mount('reactionsSlot', `<div id="reactions" class="reactions">
    ${REACTIONS.map((e) => `<button type="button" data-emoji="${e}" aria-label="${e}">${e}</button>`).join('')}
  </div>`);

  $('reactions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-emoji]');
    if (b) socket.emit('react', b.dataset.emoji);
  });

  socket.on('react', ({ id, emoji }) => {
    const pr = playerRect(id);
    if (pr) spawnParticles(pr.r.right - 24, pr.r.top + pr.r.height / 2, emoji);
    else { // 플레이어 목록이 화면 밖이면 리액션 바 위에서
      const r = $('reactions').getBoundingClientRect();
      spawnParticles(r.left + r.width / 2, r.top, emoji);
    }
    Sound.play('pop');
  });
}
