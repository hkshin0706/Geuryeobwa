// 게임 화면 레이아웃 + 입장/나가기 처리. 각 영역은 기능 모듈이 채움
import { $, show, toast } from '../core/dom.js';
import { store, emit } from '../core/store.js';
import { socket } from '../core/socket.js';
import { soundButtonHTML } from '../core/soundToggle.js';

export const gameTemplate = `
  <section id="game" class="screen">
    <header class="topbar">
      <button id="leaveBtn" class="btn small ghost">← 나가기</button>
      <div class="round-info"><span id="roundLabel">대기실</span><span id="topicChip" class="topic-chip hidden"></span></div>
      <div id="wordDisplay" class="word-display"></div>
      <div id="timer" class="timer hidden">--</div>
      ${soundButtonHTML()}
      <button id="inviteBtn" class="btn small">초대 <b id="roomCodeLabel"></b></button>
    </header>

    <main class="game-grid">
      <aside class="players"><ul id="playerList"></ul></aside>

      <div class="board">
        <div class="canvas-wrap">
          <canvas id="canvas" width="800" height="600"></canvas>
          <div id="overlay" class="overlay"><div id="overlayContent"></div></div>
        </div>
        <div id="toolbarSlot"></div>
      </div>

      <aside class="chat" id="chatSlot"></aside>
    </main>
  </section>`;

export function initGameView() {
  socket.on('joined', ({ code, me }) => {
    Object.assign(store, { me, lastResult: null, lastRanking: null, lastXp: null, gallery: [] });
    history.replaceState(null, '', `?room=${code}`);
    emit('joined');
    show('game');
  });

  $('leaveBtn').onclick = () => {
    socket.emit('leaveRoom');
    store.room = null;
    history.replaceState(null, '', location.pathname);
    show('home');
  };

  socket.on('disconnect', () => {
    if (store.room) toast('서버 연결이 끊겼어요. 다시 입장해 주세요.');
    store.room = null;
    show('home');
  });

  socket.on('errorMsg', toast);
}
