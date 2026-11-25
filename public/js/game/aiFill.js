// ✨ AI로 보충하기: 출제자가 짧은 설명을 쓰면 지금 캔버스를 AI가 완성 그림으로 바꿔 줌
// 턴당 1회 · 사용하면 그 턴 출제자 점수 감소 · 설명에 정답이 들어 있으면 서버가 반려
import { $, mount, toast } from '../core/dom.js';
import { store, on, canDraw } from '../core/store.js';
import { socket } from '../core/socket.js';
import { toImage } from './canvas.js';

const buttonHTML = `
  <button id="aiBtn" class="tool ai-tool" type="button" title="AI로 보충하기 (턴당 1회 · 출제자 점수 감소)" aria-haspopup="true">✨</button>
  <form id="aiPopover" class="popover ai-popover hidden" autocomplete="off">
    <b>✨ AI로 보충하기</b>
    <input id="aiPrompt" class="text-input" maxlength="100" placeholder="무엇을 그렸나요?" />
    <small>* 턴당 1번 · 쓰면 이번 턴 출제자 점수가 줄어요 (정답자당 +25 → +10)<br />* 설명에 정답 단어는 쓸 수 없어요</small>
    <button id="aiSubmit" class="btn primary small" type="submit">보충하기</button>
  </form>`;

const badgeHTML = '<div id="aiBadge" class="ai-badge hidden"><span class="ai-spin">✨</span> AI가 그림을 보충하는 중... <span id="aiBadgePause"></span></div>';
// AI 에 보내는 스케치 크기: 512x384 로 줄여도 빨라지지 않아서(27초 vs 원본 16초) 원본 그대로 보냄
const SKETCH_W = 800, SKETCH_H = 600;

let waiting = false; // 서버 응답(정답 검사) 대기 중

function closePopover() {
  $('aiPopover').classList.add('hidden');
}

function submit(e) {
  e.preventDefault();
  const prompt = $('aiPrompt').value.trim();
  if (!prompt) { toast('무엇을 그렸는지 짧게 써 주세요'); return; }
  waiting = true;
  render();
  socket.emit('aiFill', { image: toImage(SKETCH_W, SKETCH_H), prompt }, (res) => {
    waiting = false;
    if (res?.error) toast(res.error);
    else { $('aiPrompt').value = ''; closePopover(); }
    render();
  });
}

function render() {
  const room = store.room;
  const ai = room?.state === 'drawing' ? room.ai : null;
  const mine = canDraw();
  $('aiBtn').disabled = !mine || !!ai || waiting;
  $('aiBtn').title = ai ? '이번 턴에는 이미 사용했어요' : 'AI로 보충하기 (턴당 1회 · 출제자 점수 감소)';
  $('aiSubmit').disabled = waiting;
  $('aiSubmit').textContent = waiting ? '검사 중...' : '보충하기';
  if (!mine || ai === 'done') closePopover();
  if (ai === 'pending') closePopover();
  $('aiBadge').classList.toggle('hidden', ai !== 'pending');
  $('aiBadgePause').textContent = room?.pausedLeft != null ? '(시간 멈춤 ⏸)' : '(시간 흐르는 중)';
}

export function initAiFill() {
  mount('aiSlot', buttonHTML);
  mount(document.querySelector('.canvas-wrap'), badgeHTML);

  $('aiBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = $('aiPopover').classList.toggle('hidden') === false;
    if (open) $('aiPrompt').focus();
  });
  $('aiPopover').addEventListener('submit', submit);
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#aiSlot')) closePopover(); });
  on('escape', closePopover);
  on('render', render);
  socket.on('aiImage', () => toast('✨ AI 그림 도착!'));
}
