// 채팅창 (정답 입력 겸용)
import { $, mount, colorFor } from '../core/dom.js';
import { on, amDrawer, store } from '../core/store.js';
import { socket } from '../core/socket.js';
import { Sound } from '../core/sound.js';

const html = `
  <ul id="chatLog"></ul>
  <div id="reactionsSlot"></div>
  <form id="chatForm">
    <input id="chatInput" maxlength="60" placeholder="정답을 입력하세요" autocomplete="off" />
    <button class="btn primary">전송</button>
  </form>`;

const MAX_LINES = 200;

function append(m) {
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
  while (log.children.length > MAX_LINES) log.firstChild.remove();
  if (atBottom || !m.name) log.scrollTop = log.scrollHeight;
  if (m.kind === 'user' || m.kind === 'guessed') Sound.play('chat');
  if (m.kind === 'join') Sound.play('join');
}

export function initChat() {
  mount('chatSlot', html);
  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    socket.emit('chat', text);
    $('chatInput').value = '';
  });
  socket.on('chat', append);
  on('joined', () => { $('chatLog').innerHTML = ''; });
  on('render', () => {
    const guessing = store.room?.state === 'drawing' && !amDrawer();
    $('chatInput').placeholder = guessing ? '정답을 입력하세요' : '채팅을 입력하세요';
  });
}
