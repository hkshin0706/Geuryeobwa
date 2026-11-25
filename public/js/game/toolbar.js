// 그리기 툴바: 색/굵기/도구 선택, 도형 팝오버
import { $, mount, toast } from '../core/dom.js';
import { on, canDraw } from '../core/store.js';
import { socket } from '../core/socket.js';

export const COLORS = ['#000000', '#7f7f7f', '#ffffff', '#e53935', '#ff9800', '#fdd835', '#43a047', '#1e88e5', '#3949ab', '#8e24aa', '#ec407a', '#795548'];
const SIZES = [3, 7, 14, 28];
const SHAPES = [
  { k: 'line', icon: '╱', title: '직선' },
  { k: 'rect', icon: '▭', title: '사각형' },
  { k: 'circle', icon: '◯', title: '원' },
  { k: 'frect', icon: '■', title: '채운 사각형' },
  { k: 'fcircle', icon: '●', title: '채운 원' },
];

/** 현재 도구 상태 (drawInput.js 가 읽음) */
export const tools = {
  color: '#000000',
  size: 7,
  tool: 'pen',          // pen | fill | pick | shape | eraser
  shapeKind: 'rect',
  beforePick: 'pen',    // 스포이드 사용 후 돌아갈 도구
};

const html = `
  <div id="toolbar" class="toolbar hidden">
    <label class="current-color" title="현재 색 (눌러서 직접 고르기)">
      <input id="colorPicker" type="color" value="#000000" />
      <span id="currentColor"></span>
    </label>
    <div id="colors" class="colors">
      ${COLORS.map((c) => `<button class="swatch" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}
    </div>
    <div class="sizes" id="sizes">
      ${SIZES.map((s) => `<button class="size" data-size="${s}" aria-label="굵기 ${s}" title="굵기 ([ / ] 로 조절)"><i style="width:${Math.min(22, s)}px;height:${Math.min(22, s)}px"></i></button>`).join('')}
    </div>
    <div class="tools">
      <button class="tool" data-tool="pen" title="펜 (B)">✏️</button>
      <button class="tool" data-tool="fill" title="페인트 채우기 (G)">🪣</button>
      <button class="tool" data-tool="pick" title="스포이드 색 추출 (I)">💧</button>
      <div class="popover-anchor">
        <button id="shapeBtn" class="tool" title="도형 (U) · Shift+드래그: 정사각형/정원/수평·수직선" aria-haspopup="true" aria-expanded="false">
          <span id="shapeIcon">▭</span><small class="caret-mark">▴</small>
        </button>
        <div id="shapePopover" class="popover hidden" role="menu">
          ${SHAPES.map((s) => `<button class="tool" data-shape="${s.k}" title="${s.title}">${s.icon}</button>`).join('')}
        </div>
      </div>
      <button class="tool" data-tool="eraser" title="지우개 (E)">🧽</button>
      <button class="tool" data-action="undo" title="되돌리기 (Ctrl+Z)">↩️</button>
      <button class="tool" data-action="clear" title="전체 지우기">🗑️</button>
      <div id="aiSlot" class="popover-anchor"></div>
    </div>
  </div>`;

export function setTool(tool) {
  if (tool === 'pick' && tools.tool !== 'pick') tools.beforePick = tools.tool === 'eraser' ? 'pen' : tools.tool;
  tools.tool = tool;
  refresh();
}

export function setColor(c) {
  tools.color = c.toLowerCase();
  if (tools.tool === 'eraser' || tools.tool === 'pick') tools.tool = 'pen';
  refresh();
}

/** 스포이드로 색을 고른 뒤 이전 도구로 복귀 */
export function pickedColor(hex) {
  tools.tool = tools.beforePick;
  setColor(hex);
  toast(`색을 가져왔어요 ${hex}`);
}

function refresh() {
  const { color, size, tool, shapeKind } = tools;
  document.querySelectorAll('#toolbar .swatch').forEach((el) => el.classList.toggle('active', tool !== 'eraser' && el.dataset.color === color));
  document.querySelectorAll('#toolbar .size').forEach((el) => el.classList.toggle('active', +el.dataset.size === size));
  document.querySelectorAll('#toolbar [data-tool]').forEach((el) => el.classList.toggle('active', el.dataset.tool === tool));
  document.querySelectorAll('#toolbar [data-shape]').forEach((el) => el.classList.toggle('active', el.dataset.shape === shapeKind));
  $('shapeBtn').classList.toggle('active', tool === 'shape');
  $('shapeIcon').textContent = SHAPES.find((s) => s.k === shapeKind).icon;
  $('currentColor').style.background = color;
  $('colorPicker').value = color;
  $('canvas').classList.toggle('fill-mode', tool === 'fill' || tool === 'pick');
}

// ---------- 단축키 (내 차례일 때만, 입력칸에 타이핑 중이면 무시) ----------
const TOOL_KEYS = { b: 'pen', e: 'eraser', g: 'fill', i: 'pick', u: 'shape' };

function onShortcut(e) {
  if (!canDraw() || e.altKey) return;
  const t = e.target;
  if (t.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  if (document.querySelector('.modal:not(.hidden)')) return;
  const key = e.key.toLowerCase();

  if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) { // 되돌리기
    e.preventDefault();
    socket.emit('undo');
    return;
  }
  if (e.ctrlKey || e.metaKey) return;
  if (TOOL_KEYS[key]) { e.preventDefault(); setTool(TOOL_KEYS[key]); return; }
  if (key === '[' || key === ']') { // 굵기 한 단계 작게/크게
    const i = SIZES.indexOf(tools.size) + (key === ']' ? 1 : -1);
    if (SIZES[i]) { tools.size = SIZES[i]; refresh(); }
  }
}

function closePopover() {
  $('shapePopover').classList.add('hidden');
  $('shapeBtn').setAttribute('aria-expanded', 'false');
}

export function initToolbar() {
  mount('toolbarSlot', html);
  const bar = $('toolbar');

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.color) setColor(b.dataset.color);
    else if (b.dataset.size) {
      tools.size = +b.dataset.size;
      if (tools.tool === 'fill' || tools.tool === 'pick') tools.tool = 'pen';
      refresh();
    } else if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.dataset.shape) { tools.shapeKind = b.dataset.shape; closePopover(); setTool('shape'); }
    else if (b.dataset.action === 'undo') socket.emit('undo');
    else if (b.dataset.action === 'clear') socket.emit('clearCanvas');
  });
  $('colorPicker').addEventListener('input', (e) => setColor(e.target.value));

  $('shapeBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = $('shapePopover').classList.toggle('hidden') === false;
    $('shapeBtn').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.popover-anchor')) closePopover(); });
  on('escape', closePopover);
  document.addEventListener('keydown', onShortcut);

  // 내가 그리는 차례일 때만 툴바 표시
  on('render', () => {
    const visible = canDraw();
    bar.classList.toggle('hidden', !visible);
    if (!visible) closePopover();
    $('canvas').classList.toggle('can-draw', visible);
  });

  refresh();
}
