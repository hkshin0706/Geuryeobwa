// 공개 방 목록 + 방 만들기 / 방 코드 참가 패널
import { $, esc, mount, toast } from '../core/dom.js';
import { myName } from '../core/store.js';
import { socket } from '../core/socket.js';
import { registerModal, openModal, closeModal } from '../core/modal.js';
import { timeSliderHTML } from '../core/timeSlider.js';
import { CATEGORIES } from '../core/topics.js';

const listHTML = `
  <div class="card">
    <div class="card-head">
      <h2 class="card-title">공개 방 목록</h2>
      <span class="muted small">최대 6명</span>
    </div>
    <ul id="roomList" class="room-list"></ul>
  </div>`;

const actionsHTML = `
  <div class="home-actions">
    <button id="openCreateBtn" class="btn primary big">🎨 방 만들기</button>
    <button id="openJoinBtn" class="btn big">🔑 방 코드로 참가</button>
  </div>`;

const createModalHTML = `
  <div id="createModal" class="modal hidden">
    <div class="modal-box">
      <h3>방 만들기</h3>
      <label class="field"><span>방 제목</span>
        <input id="setTitle" class="text-input" maxlength="20" autocomplete="off" />
      </label>
      <label class="field"><span>라운드</span>
        <select id="setRounds">${[1, 2, 3, 5].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n}라운드</option>`).join('')}</select>
      </label>
      <label class="field"><span>제한시간</span>
        ${timeSliderHTML('id="setTime"')}
      </label>
      <label class="field"><span>주제</span>
        <select id="setCategory">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select>
      </label>
      <label class="check"><input id="setPublic" type="checkbox" checked /> 공개 방 목록에 표시</label>
      <div class="modal-actions">
        <button class="btn" data-close>취소</button>
        <button id="createBtn" class="btn primary">만들기</button>
      </div>
    </div>
  </div>`;

const joinModalHTML = `
  <div id="joinModal" class="modal hidden">
    <div class="modal-box">
      <h3>방 코드로 참가</h3>
      <input id="codeInput" class="code-input" maxlength="5" placeholder="ABCDE" autocomplete="off" />
      <div class="modal-actions">
        <button class="btn" data-close>취소</button>
        <button id="joinBtn" class="btn primary">참가</button>
      </div>
    </div>
  </div>`;

function renderList(list) {
  $('roomList').innerHTML = list.length
    ? list.map((r) => `
      <li>
        <div>
          <div><b class="room-title">${esc(r.title || `${r.host}님의 방`)}</b> <span class="code">${esc(r.code)}</span></div>
          <div class="meta">${r.count}/${r.max}명 · ${esc(r.category)}
            <span class="badge ${r.state === 'lobby' ? '' : 'playing'}">${r.state === 'lobby' ? '대기중' : '게임중'}</span></div>
        </div>
        <button class="btn small" data-code="${esc(r.code)}" ${r.count >= r.max ? 'disabled' : ''}>입장</button>
      </li>`).join('')
    : '<li class="empty">열린 방이 없어요. 먼저 만들어 보세요!</li>';
}

function createRoom() {
  closeModal('createModal');
  socket.emit('createRoom', {
    name: myName(),
    title: $('setTitle').value.trim(),
    settings: {
      rounds: $('setRounds').value, drawTime: $('setTime').value,
      category: $('setCategory').value, isPublic: $('setPublic').checked,
    },
  });
}

function join(code) {
  code = String(code || '').trim().toUpperCase();
  if (code.length !== 5) { toast('5자리 방 코드를 입력하세요'); return; }
  closeModal('joinModal');
  socket.emit('joinRoom', { code, name: myName() });
}

export function initRooms() {
  mount('roomListSlot', listHTML);
  mount('homeActionsSlot', actionsHTML);
  registerModal(createModalHTML);
  registerModal(joinModalHTML);

  $('openCreateBtn').onclick = () => {
    $('setTitle').value = '';
    $('setTitle').placeholder = `${myName()}님의 방`; // 비워 두면 이 이름으로 표시
    openModal('createModal', 'setTitle');
  };
  $('openJoinBtn').onclick = () => { $('codeInput').value = ''; openModal('joinModal', 'codeInput'); };
  $('createBtn').onclick = createRoom;
  $('joinBtn').onclick = () => join($('codeInput').value);
  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') join($('codeInput').value); });
  $('roomList').addEventListener('click', (e) => { if (e.target.dataset?.code) join(e.target.dataset.code); });

  socket.on('roomList', renderList);

  // 초대 링크(?room=CODE)로 들어오면 참가 패널을 코드가 채워진 상태로 열기
  const code = new URLSearchParams(location.search).get('room');
  if (code) {
    $('codeInput').value = code.toUpperCase().slice(0, 5);
    openModal('joinModal');
  }
}
