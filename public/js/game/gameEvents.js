// 게임 진행 소켓 이벤트 → store 갱신 + 'render' 발행 (+ 효과음/이펙트)
import { toast } from '../core/dom.js';
import { store, emit } from '../core/store.js';
import { socket } from '../core/socket.js';
import { Sound } from '../core/sound.js';
import { playerRect } from './players.js';
import { confettiAt, celebrate, pulse } from './effects.js';

const render = () => emit('render');

export function initGameEvents() {
  socket.on('state', (s) => {
    const prev = store.room;
    store.room = s;
    store.clockOffset = s.now - Date.now();
    if (s.state === 'lobby' && prev && prev.state !== 'lobby') emit('gameEnded');
    if (s.state !== 'choosing') { store.choices = []; store.customOpen = false; }
    if (s.state === 'drawing') store.lastResult = null;
    if (s.state !== 'lobby') store.lastRanking = null;
    render();
  });

  socket.on('gameStarted', () => { store.lastXp = null; });

  socket.on('chooseWord', (list) => {
    store.choices = list;
    store.customOpen = false;
    Sound.play('myTurn');
    render();
  });

  socket.on('turnStart', () => Sound.play('turnStart'));

  socket.on('turnResult', (r) => {
    store.lastResult = r;
    if (r.reason === 'timeout') Sound.play('timeUp');
  });

  socket.on('correct', ({ id }) => {
    const pr = playerRect(id);
    if (pr) pulse(pr.li);
    if (id === store.me) {
      Sound.play('correct');
      confettiAt(innerWidth / 2, innerHeight * 0.6, { particleCount: 140, spread: 100, startVelocity: 45 });
    } else {
      Sound.play('otherCorrect');
      if (pr) confettiAt(pr.r.left + pr.r.width / 2, pr.r.top + pr.r.height / 2, { particleCount: 35, spread: 50, startVelocity: 25 });
    }
  });

  socket.on('youGuessed', () => toast('정답! 🎉'));

  socket.on('gameOver', ({ ranking, aborted }) => {
    store.lastRanking = ranking;
    if (!aborted) { Sound.play('fanfare'); celebrate(); }
  });

  socket.on('xpGained', (x) => {
    store.lastXp = x;
    store.account = x.user;
    emit('account');
    if (x.leveledUp) setTimeout(() => { Sound.play('levelUp'); toast(`🎉 레벨 업! Lv.${x.user.level}`); }, 1200);
    render();
  });
}
