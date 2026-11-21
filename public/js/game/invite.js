// 친구 초대: 링크 + QR 코드
// localhost로 열었으면 휴대폰이 접속할 수 있게 PC의 사설 IPv4 주소로 링크 생성
import { $, toast } from '../core/dom.js';
import { store, on, emit } from '../core/store.js';
import { registerModal, openModal } from '../core/modal.js';

const modalHTML = `
  <div id="inviteModal" class="modal hidden">
    <div class="modal-box">
      <h3>친구 초대</h3>
      <div id="qr" class="qr"></div>
      <p class="invite-code" id="inviteCode"></p>
      <input id="inviteLink" readonly />
      <div class="modal-actions">
        <button id="copyBtn" class="btn primary">링크 복사</button>
        <button class="btn" data-close>닫기</button>
      </div>
    </div>
  </div>`;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
let origin = location.origin;

async function resolveOrigin() {
  if (!LOCAL_HOSTS.includes(location.hostname)) return;
  try {
    const { ip } = await (await fetch('/api/lan-ip')).json();
    if (ip) origin = `${location.protocol}//${ip}${location.port ? `:${location.port}` : ''}`;
  } catch { /* 그대로 localhost */ }
}

function open() {
  if (!store.room) return;
  const link = `${origin}${location.pathname}?room=${store.room.code}`;
  $('inviteLink').value = link;
  $('inviteCode').textContent = store.room.code;
  $('qr').innerHTML = '';
  if (window.QRCode) new window.QRCode($('qr'), { text: link, width: 180, height: 180 });
  openModal('inviteModal');
}

async function copy() {
  try { await navigator.clipboard.writeText($('inviteLink').value); toast('링크를 복사했어요'); }
  catch { $('inviteLink').select(); toast('링크를 길게 눌러 복사하세요'); }
}

export function initInvite() {
  registerModal(modalHTML);
  $('inviteBtn').onclick = () => emit('openInvite');
  $('copyBtn').onclick = copy;
  on('openInvite', open);
  resolveOrigin();
}
