// 캔버스 마우스/터치 입력 → 그리기 명령 생성 후 서버로 전송
import { store, canDraw } from '../core/store.js';
import { socket } from '../core/socket.js';
import { W, H, getCanvas, addOp, drawShape, colorAt, snapshot, restore, onCleared, isMorphing } from './canvas.js';
import { tools, pickedColor } from './toolbar.js';

let drawing = false, last = null, sid = null, strokeCount = 0;
let shapeStart = null, shapeSnapshot = null, shapeEnd = null, shiftDown = false;

function pos(e) {
  const r = getCanvas().getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
    y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
  };
}

/** 로컬에 바로 그리고 서버로 전송 (지연 없이 보이도록) */
function send(op) {
  addOp(op);
  socket.emit('draw', op);
}

/**
 * Shift 를 누르고 있으면 모양 고정: 사각형·원 → 정사각형·정원, 직선 → 수평/수직/45°
 * (좌표는 0~1 정규화라 가로세로 비율이 달라서 픽셀 기준으로 계산, 짧은 쪽에 맞춰 캔버스 밖으로 안 나감)
 */
function constrain(a, b) {
  const dx = (b.x - a.x) * W, dy = (b.y - a.y) * H;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (tools.shapeKind === 'line') {
    if (ay < ax * Math.tan(Math.PI / 8)) return { x: b.x, y: a.y };          // 수평
    if (ax < ay * Math.tan(Math.PI / 8)) return { x: a.x, y: b.y };          // 수직
  }
  const s = Math.min(ax, ay);                                                // 정사각형 / 정원 / 45°
  return { x: a.x + (Math.sign(dx) * s) / W, y: a.y + (Math.sign(dy) * s) / H };
}

function shapeOp(a, b) {
  const end = shiftDown ? constrain(a, b) : b;
  return { t: 'shape', k: tools.shapeKind, sid, x0: a.x, y0: a.y, x1: end.x, y1: end.y, c: tools.color, w: tools.size };
}

/** 도형 미리보기 다시 그리기 (드래그 중 Shift 를 누르거나 뗄 때도 바로 반영) */
function previewShape() {
  if (!shapeSnapshot || !shapeEnd) return;
  restore(shapeSnapshot);
  drawShape(shapeOp(shapeStart, shapeEnd));
}

function segOp(a, b) {
  const eraser = tools.tool === 'eraser';
  return { sid, x0: a.x, y0: a.y, x1: b.x, y1: b.y, c: eraser ? '#ffffff' : tools.color, w: eraser ? tools.size * 2 : tools.size };
}

function onDown(e) {
  if (!canDraw() || isMorphing()) return; // AI 그림 전환 연출(3초) 중에는 잠시 대기
  e.preventDefault();
  const p = pos(e);
  sid = `${store.me.slice(0, 6)}-${strokeCount++}`;

  if (tools.tool === 'pick') return pickedColor(colorAt(p.x, p.y));
  if (tools.tool === 'fill') return send({ t: 'fill', sid, x: p.x, y: p.y, c: tools.color });

  getCanvas().setPointerCapture(e.pointerId);
  drawing = true;
  if (tools.tool === 'shape') {
    shapeStart = p;
    shapeSnapshot = snapshot();
    return;
  }
  last = p;
  send(segOp(last, { x: last.x + 0.0001, y: last.y + 0.0001 })); // 점 찍기
}

function onMove(e) {
  if (!drawing) return;
  const p = pos(e);
  if (tools.tool === 'shape') { // 드래그 중 미리보기
    shiftDown = e.shiftKey;
    shapeEnd = p;
    previewShape();
    return;
  }
  if (Math.hypot((p.x - last.x) * W, (p.y - last.y) * H) < 2) return;
  send(segOp(last, p));
  last = p;
}

function onUp(e) {
  if (drawing && tools.tool === 'shape' && shapeSnapshot) {
    restore(shapeSnapshot);
    shiftDown = e.shiftKey;
    const op = shapeOp(shapeStart, pos(e));
    if (canDraw() && Math.hypot((op.x1 - op.x0) * W, (op.y1 - op.y0) * H) > 3) send(op);
  }
  reset();
}

function reset() {
  drawing = false; last = null; shapeSnapshot = null; shapeStart = null; shapeEnd = null;
}

export function initDrawInput() {
  const canvas = getCanvas();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  onCleared(reset);
  // 마우스를 멈춘 채 Shift 만 눌러도 미리보기가 바로 바뀌게
  const onShift = (e) => {
    if (e.key !== 'Shift' || !drawing || tools.tool !== 'shape') return;
    shiftDown = e.type === 'keydown';
    previewShape();
  };
  addEventListener('keydown', onShift);
  addEventListener('keyup', onShift);
}
