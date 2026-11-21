// 로그인 / 회원가입 패널
import { $, toast } from '../core/dom.js';
import { store, on, emit } from '../core/store.js';
import { storage } from '../core/storage.js';
import { api } from '../core/api.js';
import { registerModal, openModal, closeModal } from '../core/modal.js';
import { reconnect } from '../core/socket.js';

const modalHTML = `
  <div id="authModal" class="modal hidden">
    <div class="modal-box">
      <div class="tabs">
        <button class="tab active" data-tab="login">로그인</button>
        <button class="tab" data-tab="signup">회원가입</button>
      </div>
      <form id="authForm" autocomplete="on">
        <label class="field"><span>아이디</span>
          <input id="authUser" name="username" maxlength="16" placeholder="영문 소문자/숫자 4~16자" autocomplete="username" />
        </label>
        <label class="field"><span>비밀번호</span>
          <input id="authPass" name="password" type="password" maxlength="64" placeholder="6자 이상" autocomplete="current-password" />
        </label>
        <label class="field signup-only hidden"><span>닉네임</span>
          <input id="authNick" maxlength="12" placeholder="게임에서 보일 이름" autocomplete="off" />
        </label>
        <p id="authError" class="form-error"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-close>취소</button>
          <button id="authSubmit" class="btn primary">로그인</button>
        </div>
      </form>
    </div>
  </div>`;

let tab = 'login';

function setTab(next) {
  tab = next;
  document.querySelectorAll('#authModal .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('#authModal .signup-only').forEach((el) => el.classList.toggle('hidden', tab !== 'signup'));
  $('authSubmit').textContent = tab === 'login' ? '로그인' : '가입하기';
  $('authPass').autocomplete = tab === 'login' ? 'current-password' : 'new-password';
  $('authError').textContent = '';
}

async function submit(e) {
  e.preventDefault();
  $('authError').textContent = '';
  const body = { username: $('authUser').value.trim(), password: $('authPass').value };
  if (tab === 'signup') body.nickname = $('authNick').value.trim();
  try {
    const data = await api(tab === 'login' ? '/api/login' : '/api/signup', body);
    storage.set('token', data.token);
    store.account = data.user;
    $('authPass').value = '';
    closeModal('authModal');
    emit('account');
    reconnect();
    toast(tab === 'login' ? `${data.user.nickname}님 환영해요!` : '가입 완료! 이제 레벨이 기록돼요 🎉');
  } catch (err) {
    $('authError').textContent = err.message;
  }
}

export function initAuth() {
  registerModal(modalHTML);
  document.querySelectorAll('#authModal .tab').forEach((t) => { t.onclick = () => setTab(t.dataset.tab); });
  $('authForm').addEventListener('submit', submit);
  on('openAuth', () => {
    setTab('login');
    $('authNick').value = store.guestName;
    openModal('authModal', 'authUser');
  });
}
