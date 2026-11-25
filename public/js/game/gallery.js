// 그림 갤러리: 턴이 끝날 때마다 캔버스를 저장, 게임 종료 후 모아보기
import { $, esc, toast } from '../core/dom.js';
import { store, on } from '../core/store.js';
import { socket } from '../core/socket.js';
import { registerModal, openModal } from '../core/modal.js';
import { toImage, toJpeg } from './canvas.js';

const galleryModalHTML = `
  <div id="galleryModal" class="modal hidden">
    <div class="modal-box gallery-box">
      <h3>🖼️ 이번 판 그림 모음</h3>
      <div id="galleryGrid" class="gallery-grid"></div>
      <div class="modal-actions"><button class="btn" data-close>닫기</button></div>
    </div>
  </div>`;

// 그림 크게 보기: 왼쪽 그림 / 오른쪽 정보 + 버튼 (좁은 화면에서는 위아래)
const viewerModalHTML = `
  <div id="viewerModal" class="modal hidden">
    <div class="modal-box viewer-box">
      <div class="viewer-img"><img id="viewerImg" alt="" /></div>
      <aside class="viewer-side">
        <h3 id="viewerWord" class="viewer-word"></h3>
        <div id="viewerToggle" class="viewer-toggle hidden" role="tablist">
          <button type="button" data-v="final" class="active">✨ AI 그림</button>
          <button type="button" data-v="sketch">✏️ 원본</button>
        </div>
        <dl id="viewerInfo" class="viewer-info"></dl>
        <div class="viewer-actions">
          <a id="viewerDownload" class="btn primary" download>💾 저장</a>
          <button class="btn" data-close>닫기</button>
        </div>
      </aside>
    </div>
  </div>`;

/** 맞힌 결과 문구: 출제자 입장에서 성공/실패 */
export function resultText(guessed, guessers) {
  if (!guessers) return `${guessed}명 정답`;
  if (guessed >= guessers) return `🎉 모두 맞힘 (${guessed}/${guessers}명)`;
  if (guessed === 0) return `😢 아무도 못 맞힘 (0/${guessers}명)`;
  return `👍 ${guessed}/${guessers}명 맞힘`;
}

export function openGallery() {
  $('galleryGrid').innerHTML = store.gallery.length
    ? store.gallery.map((g, i) => `
      <button class="gallery-item" data-i="${i}">
        ${thumbHTML(g.img, g.aiSketch, g.word)}
        <div><b>${g.ai ? '✨ ' : ''}${esc(g.word)}</b><span class="by">✏️ ${esc(g.drawer)}${g.ai ? ' + AI' : ''} · ${g.guessed}명 정답</span></div>
      </button>`).join('')
    : '<p class="gallery-empty">저장된 그림이 없어요.</p>';
  openModal('galleryModal');
}

/** 썸네일: AI 를 쓴 그림이면 왼쪽 절반 원본 / 오른쪽 절반 AI 그림 */
export function thumbHTML(img, sketch, alt) {
  if (!sketch) return `<img src="${esc(img)}" alt="${esc(alt)}" loading="lazy" />`;
  return `<span class="thumb-split" title="왼쪽: 원본 · 오른쪽: AI">
      <img src="${esc(sketch)}" alt="${esc(alt)} 원본" loading="lazy" />
      <img class="thumb-ai" src="${esc(img)}" alt="${esc(alt)} AI" loading="lazy" />
    </span>`;
}

let viewing = null; // 지금 보고 있는 그림 (원본 토글용)

/** 'final' = 최종(AI) 그림, 'sketch' = AI 보충 전 원본 */
function showVersion(which) {
  const useSketch = which === 'sketch' && viewing.sketch;
  const src = useSketch ? viewing.sketch : viewing.img;
  $('viewerImg').src = src;
  $('viewerDownload').href = src;
  $('viewerDownload').download = useSketch ? viewing.filename.replace(/(\.\w+)$/, '_원본.png') : viewing.filename;
  document.querySelectorAll('#viewerToggle button').forEach((b) => b.classList.toggle('active', b.dataset.v === (useSketch ? 'sketch' : 'final')));
}

/**
 * @param {{ img: string, sketch?: string, word: string, info: [string, string][], filename: string }} v
 * info: 오른쪽에 보여줄 [항목, 값] 목록 / sketch: AI 보충 전 원본 (있으면 토글 표시)
 */
export function openViewer(v) {
  viewing = v;
  $('viewerWord').textContent = `「${v.word}」`;
  $('viewerInfo').innerHTML = v.info.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('');
  $('viewerToggle').classList.toggle('hidden', !v.sketch);
  showVersion('final');
  openModal('viewerModal');
}

function openGameViewer(g) {
  openViewer({
    img: g.img,
    sketch: g.aiSketch,
    word: g.word,
    info: [
      ['그린 사람', g.drawer],
      ['결과', resultText(g.guessed, g.guessers)],
      ['AI 보충', g.ai ? '✨ 사용' : '사용 안 함'],
      ...(g.aiPrompt ? [['AI에 쓴 설명', `“${g.aiPrompt}”`]] : []),
    ],
    filename: `그려봐_${g.word}_${g.drawer}.png`,
  });
}

export function initGallery() {
  registerModal(galleryModalHTML);
  registerModal(viewerModalHTML);
  $('viewerToggle').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (b && viewing) showVersion(b.dataset.v);
  });

  $('galleryGrid').addEventListener('click', (e) => {
    const item = e.target.closest('.gallery-item');
    if (item) openGameViewer(store.gallery[+item.dataset.i]);
  });

  socket.on('gameStarted', () => { store.gallery = []; });
  socket.on('turnResult', (r) => {
    if (!r.word) return;
    store.gallery.push({
      img: toImage(), word: r.word, drawer: r.drawer || '?', ai: r.aiUsed, aiPrompt: r.aiPrompt, aiSketch: r.aiSketch,
      guessed: r.guessed, guessers: Math.max(0, r.scores.length - 1),
    });
    // 내가 그린 턴 + 로그인 상태면 내 그림 보관함(S3)에 저장 요청 (서버가 출제자 본인인지 다시 확인)
    if (store.account && store.room?.drawerId === store.me) socket.emit('saveDrawing', { image: toJpeg() });
  });
  socket.on('drawingSaved', () => toast('🖼️ 내 그림 보관함에 저장했어요'));
  socket.on('gameOver', ({ aborted }) => {
    if (aborted || !store.gallery.length) return;
    setTimeout(() => { if (store.room?.state === 'lobby') openGallery(); }, 2500);
  });
  on('openGallery', openGallery);
}
