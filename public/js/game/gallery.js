// 그림 갤러리: 턴이 끝날 때마다 캔버스를 저장, 게임 종료 후 모아보기
import { $, esc } from '../core/dom.js';
import { store, on } from '../core/store.js';
import { socket } from '../core/socket.js';
import { registerModal, openModal } from '../core/modal.js';
import { toImage } from './canvas.js';

const galleryModalHTML = `
  <div id="galleryModal" class="modal hidden">
    <div class="modal-box gallery-box">
      <h3>🖼️ 이번 판 그림 모음</h3>
      <div id="galleryGrid" class="gallery-grid"></div>
      <div class="modal-actions"><button class="btn" data-close>닫기</button></div>
    </div>
  </div>`;

const viewerModalHTML = `
  <div id="viewerModal" class="modal hidden">
    <div class="modal-box viewer-box">
      <img id="viewerImg" alt="" />
      <p id="viewerCaption" class="viewer-caption"></p>
      <div class="modal-actions">
        <a id="viewerDownload" class="btn primary" download>💾 저장</a>
        <button class="btn" data-close>닫기</button>
      </div>
    </div>
  </div>`;

export function openGallery() {
  $('galleryGrid').innerHTML = store.gallery.length
    ? store.gallery.map((g, i) => `
      <button class="gallery-item" data-i="${i}">
        <img src="${g.img}" alt="${esc(g.word)}" />
        <div><b>${esc(g.word)}</b><span class="by">✏️ ${esc(g.drawer)} · ${g.guessed}명 정답</span></div>
      </button>`).join('')
    : '<p class="gallery-empty">저장된 그림이 없어요.</p>';
  openModal('galleryModal');
}

function openViewer(g) {
  $('viewerImg').src = g.img;
  $('viewerCaption').textContent = `「${g.word}」 by ${g.drawer}`;
  $('viewerDownload').href = g.img;
  $('viewerDownload').download = `그려봐_${g.word}_${g.drawer}.png`;
  openModal('viewerModal');
}

export function initGallery() {
  registerModal(galleryModalHTML);
  registerModal(viewerModalHTML);

  $('galleryGrid').addEventListener('click', (e) => {
    const item = e.target.closest('.gallery-item');
    if (item) openViewer(store.gallery[+item.dataset.i]);
  });

  socket.on('gameStarted', () => { store.gallery = []; });
  socket.on('turnResult', (r) => {
    if (r.word) store.gallery.push({ img: toImage(), word: r.word, drawer: r.drawer || '?', guessed: r.guessed });
  });
  socket.on('gameOver', ({ aborted }) => {
    if (aborted || !store.gallery.length) return;
    setTimeout(() => { if (store.room?.state === 'lobby') openGallery(); }, 2500);
  });
  on('openGallery', openGallery);
}
