// 내 그림 보관함: 로그인 계정이 최근에 그린 그림 10장 (서버가 S3 임시 주소로 내려줌)
import { $, esc, toast } from '../core/dom.js';
import { on } from '../core/store.js';
import { api } from '../core/api.js';
import { registerModal, openModal } from '../core/modal.js';
import { openViewer, resultText, thumbHTML } from '../game/gallery.js';

const modalHTML = `
  <div id="myDrawingsModal" class="modal hidden">
    <div class="modal-box gallery-box">
      <h3>🖼️ 내 그림 보관함 <small class="muted">최근 10장</small></h3>
      <div id="myDrawingsGrid" class="gallery-grid"></div>
      <div class="modal-actions"><button class="btn" data-close>닫기</button></div>
    </div>
  </div>`;

let items = [];
const dateText = (ms) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

async function open() {
  $('myDrawingsGrid').innerHTML = '<p class="gallery-empty">불러오는 중...</p>';
  openModal('myDrawingsModal');
  try {
    items = (await api('/api/me/drawings')).drawings;
  } catch (e) {
    $('myDrawingsGrid').innerHTML = `<p class="gallery-empty">${esc(e.message)}</p>`;
    return;
  }
  $('myDrawingsGrid').innerHTML = items.length
    ? items.map((d, i) => `
      <button class="gallery-item" data-i="${i}">
        ${thumbHTML(d.url, d.sketchUrl, d.word)}
        <div><b>${d.aiUsed ? '✨ ' : ''}${esc(d.word)}</b><span class="by">${dateText(d.createdAt)}${d.guessers ? ` · ${d.guessed}/${d.guessers}명` : ''}${d.aiUsed ? ' · AI' : ''}</span></div>
      </button>`).join('')
    : '<p class="gallery-empty">아직 저장된 그림이 없어요. 로그인한 상태로 출제하면 턴이 끝날 때 자동으로 저장돼요.</p>';
}

export function initMyDrawings() {
  registerModal(modalHTML);
  $('myDrawingsGrid').addEventListener('click', (e) => {
    const item = e.target.closest('.gallery-item');
    if (!item) return;
    const d = items[+item.dataset.i];
    const when = new Date(d.createdAt).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
    openViewer({
      img: d.url,
      sketch: d.sketchUrl,
      word: d.word,
      info: [
        ['그린 날', when],
        ['결과', d.guessers ? resultText(d.guessed, d.guessers) : '기록 없음'],
        ['AI 보충', d.aiUsed ? '✨ 사용' : '사용 안 함'],
        ...(d.aiPrompt ? [['AI에 쓴 설명', `“${d.aiPrompt}”`]] : []),
      ],
      filename: `그려봐_${d.word}_${new Date(d.createdAt).toISOString().slice(0, 10)}.jpg`,
    });
  });
  on('openMyDrawings', () => open().catch((e) => toast(e.message)));
}
