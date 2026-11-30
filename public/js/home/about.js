// "그려봐란?" 발표 패널: 슬라이드를 좌우 화살표(또는 ← → 키)로 넘기고 ✕ 로 닫음
// 주소 끝에 #about 을 붙이면 바로 열림 (발표 시작용)
import { $, esc, mount } from '../core/dom.js';
import { api } from '../core/api.js';
import { registerModal, openModal, closeModal } from '../core/modal.js';
import { SLIDES } from './aboutSlides.js';

const modalHTML = `
  <div id="aboutModal" class="modal hidden about-modal">
    <div class="modal-box about-box" role="dialog" aria-modal="true" aria-labelledby="aboutTitle">
      <header class="about-head">
        <span id="aboutCount" class="about-count"></span>
        <h2 id="aboutTitle" class="about-title"></h2>
        <button class="about-close" data-close aria-label="닫기">✕</button>
      </header>
      <div id="aboutBody" class="about-body"></div>
      <footer class="about-foot">
        <button id="aboutPrev" class="about-arrow" aria-label="이전">◀</button>
        <div id="aboutDots" class="about-dots"></div>
        <button id="aboutNext" class="about-arrow" aria-label="다음">▶</button>
      </footer>
    </div>
  </div>`;

const buttonHTML = '<button id="aboutBtn" class="btn small ghost about-open">📖 그려봐란?</button>';

let index = 0;
const isOpen = () => !$('aboutModal').classList.contains('hidden');

function render() {
  const s = SLIDES[index];
  $('aboutTitle').textContent = s.title;
  $('aboutCount').textContent = `${index + 1} / ${SLIDES.length}`;
  $('aboutBody').innerHTML = s.html;
  $('aboutBody').scrollTop = 0;
  $('aboutPrev').disabled = index === 0;
  $('aboutNext').disabled = index === SLIDES.length - 1;
  $('aboutDots').innerHTML = SLIDES.map((_, i) =>
    `<button class="about-dot ${i === index ? 'active' : ''}" data-i="${i}" aria-label="${i + 1}번 슬라이드"></button>`).join('');
  if (s.live) loadLive();
}

function go(i) {
  index = Math.max(0, Math.min(SLIDES.length - 1, i));
  render();
}

export function openAbout(start = 0) {
  index = start;
  render();
  openModal('aboutModal');
}

// ---------- 실시간 서버 정보 슬라이드 ----------
const fmtUptime = (sec) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}시간 ${m}분` : `${m}분`;
};

async function loadLive() {
  const box = $('aboutLive');
  if (!box) return;
  try {
    const a = await api('/api/about');
    const row = (k, v, hint = '') => `<div class="live-item"><span>${esc(k)}</span><b>${esc(v)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
    box.innerHTML = [
      row('실행 위치', a.ec2 ? 'AWS EC2' : '로컬 PC (개발 중)', a.ec2 ? a.ec2.instanceType : ''),
      row('리전 · 가용 영역', a.ec2 ? `${a.ec2.region} · ${a.ec2.az}` : '-'),
      row('VPC 내부 IP', a.ec2?.localIp || '-', a.ec2 ? '80.80.1.0/24 퍼블릭 서브넷' : ''),
      row('접속 경로', a.viaCloudFront ? 'CloudFront (HTTPS)' : a.https ? 'HTTPS' : 'HTTP 직접 접속'),
      row('DB', a.db),
      row('그림 저장소', a.storage),
      row('지금 열린 방', `${a.rooms}개`, `${a.players}명 플레이 중`),
      row('서버 가동 시간', fmtUptime(a.uptime), `Node.js ${a.node}`),
    ].join('');
  } catch {
    box.innerHTML = '<p class="muted">서버 정보를 불러오지 못했어요.</p>';
  }
}

export function initAbout() {
  registerModal(modalHTML);
  mount('aboutSlot', buttonHTML);

  $('aboutBtn').onclick = () => openAbout(0);
  $('aboutPrev').onclick = () => go(index - 1);
  $('aboutNext').onclick = () => go(index + 1);
  $('aboutDots').addEventListener('click', (e) => {
    const d = e.target.closest('.about-dot');
    if (d) go(+d.dataset.i);
  });
  $('aboutBody').addEventListener('click', (e) => {
    if (e.target.closest('[data-about-action="start"]')) { // 시연 시작 → 방 만들기
      closeModal('aboutModal');
      $('openCreateBtn')?.click();
    }
  });

  // 키보드: ← → (스페이스/PageDown 도 다음), Home/End
  document.addEventListener('keydown', (e) => {
    if (!isOpen() || e.target.closest?.('input, textarea, select')) return;
    const next = { ArrowRight: 1, ' ': 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
    if (next) { e.preventDefault(); go(index + next); }
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(SLIDES.length - 1);
  });

  // 휴대폰: 좌우로 밀어서 넘기기
  let touchX = null;
  $('aboutBody').addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  $('aboutBody').addEventListener('touchend', (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 60) go(index + (dx < 0 ? 1 : -1));
    touchX = null;
  });

  if (location.hash === '#about') openAbout(0);
  addEventListener('hashchange', () => { if (location.hash === '#about' && !isOpen()) openAbout(0); });
}
