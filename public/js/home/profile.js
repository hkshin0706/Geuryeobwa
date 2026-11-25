// 왼쪽 위 프로필 카드 + 프로필 설정(닉네임/계정) 패널
import { $, esc, mount, toast, colorFor } from '../core/dom.js';
import { store, on, emit, myName } from '../core/store.js';
import { storage } from '../core/storage.js';
import { api } from '../core/api.js';
import { registerModal, openModal, closeModal } from '../core/modal.js';
import { reconnect } from '../core/socket.js';
import { randomName } from './names.js';

const cardHTML = `
  <div class="profile-card">
    <span id="profileAvatar" class="avatar"></span>
    <div class="profile-info">
      <div class="profile-label" id="profileLabel">게스트</div>
      <div id="profileName" class="profile-name"></div>
      <div id="profileXp" class="xp-bar hidden"><i></i></div>
    </div>
    <button id="myDrawingsBtn" class="icon-btn hidden" title="내 그림 보관함" aria-label="내 그림 보관함">🖼️</button>
    <button id="profileSettingsBtn" class="icon-btn" title="프로필 설정" aria-label="프로필 설정">⚙️</button>
    <button id="loginBtn" class="btn small">로그인</button>
  </div>`;

const modalHTML = `
  <div id="nameModal" class="modal hidden">
    <div class="modal-box">
      <h3>프로필 설정</h3>
      <label class="field"><span>닉네임</span>
        <div class="name-row">
          <input id="nameInput" maxlength="12" placeholder="닉네임 (최대 12자)" autocomplete="off" />
          <button id="randomNameBtn" class="icon-btn" title="랜덤 닉네임" aria-label="랜덤 닉네임">🎲</button>
        </div>
      </label>
      <div id="accountInfo" class="account-info hidden"></div>
      <div class="modal-actions">
        <button class="btn" data-close>취소</button>
        <button id="saveNameBtn" class="btn primary">저장</button>
      </div>
      <button id="logoutBtn" class="btn small ghost logout hidden">로그아웃</button>
    </div>
  </div>`;

const pct = (p) => `${Math.round(p * 100)}%`;

function renderCard() {
  const { account } = store;
  const name = myName();
  $('profileName').textContent = name;
  $('profileAvatar').textContent = [...name][0] || '?';
  $('profileAvatar').style.background = colorFor(name);
  $('loginBtn').classList.toggle('hidden', !!account);
  $('myDrawingsBtn').classList.toggle('hidden', !account);
  $('profileXp').classList.toggle('hidden', !account);
  if (account) {
    $('profileLabel').innerHTML = `<span class="lv">Lv.${account.level}</span>@${esc(account.username)}`;
    $('profileXp').firstElementChild.style.width = pct(account.progress);
  } else {
    $('profileLabel').textContent = '게스트';
  }
}

function openSettings() {
  const { account } = store;
  $('nameInput').value = myName();
  $('accountInfo').classList.toggle('hidden', !account);
  $('logoutBtn').classList.toggle('hidden', !account);
  if (account) {
    $('accountInfo').innerHTML = `
      <div><span class="lv">Lv.${account.level}</span><b>@${esc(account.username)}</b></div>
      <div class="xp-bar"><i style="width:${pct(account.progress)}"></i></div>
      <div class="muted small">XP ${account.xp} / ${account.nextLevelXp} · ${account.games}게임 · ${account.wins}승</div>`;
  }
  openModal('nameModal', 'nameInput');
}

async function saveName() {
  const name = $('nameInput').value.replace(/\s+/g, ' ').trim().slice(0, 12);
  if (!name) { toast('닉네임을 입력하세요'); return; }
  if (store.account) {
    try { store.account = (await api('/api/nickname', { nickname: name })).user; } catch (e) { toast(e.message); return; }
  } else {
    store.guestName = name;
    storage.set('name', name);
  }
  emit('account');
  closeModal('nameModal');
  toast('닉네임을 저장했어요');
}

async function logout() {
  try { await api('/api/logout', {}); } catch { /* ignore */ }
  storage.del('token');
  store.account = null;
  closeModal('nameModal');
  emit('account');
  reconnect();
  toast('로그아웃했어요');
}

/** 저장된 토큰으로 계정 불러오기 */
async function loadAccount() {
  if (!storage.get('token')) return;
  try { store.account = (await api('/api/me')).user; } catch (e) { if (e.status === 401) storage.del('token'); }
  emit('account');
}

export function initProfile() {
  store.guestName = (storage.get('name') || '').trim().slice(0, 12) || randomName();
  storage.set('name', store.guestName);

  mount('profileSlot', cardHTML);
  registerModal(modalHTML);

  $('profileSettingsBtn').onclick = openSettings;
  $('randomNameBtn').onclick = () => { $('nameInput').value = randomName(); $('nameInput').focus(); };
  $('saveNameBtn').onclick = saveName;
  $('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveName(); });
  $('logoutBtn').onclick = logout;
  $('loginBtn').onclick = () => emit('openAuth');
  $('myDrawingsBtn').onclick = () => emit('openMyDrawings');

  on('account', renderCard);
  renderCard();
  loadAccount();
}
