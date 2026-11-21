// 캔버스 마우스/터치 입력 → 그리기 명령 생성 후 서버로 전송
import { store, canDraw } from '../core/store.js';
import { socket } from '../core/socket.js';
import { W, H, getCanvas, drawOp, drawShape, colorAt, snapshot, restore, onCleared } from './canvas.js';
import { tools, pickedColor } from './toolbar.js';

let drawing = false, last = null, sid = null, strokeCount = 0;
let shapeStart = null, shapeSnapshot = null;

function pos(e) {
  const r = getCanvas().getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
    y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
  };
}

/** 로컬에 바로 그리고 서버로 전송 (지연 없이 보이도록) */
function send(op) {
  drawOp(op);
  socket.emit('draw', op);
}

const shapeOp = (a, b) => ({ t: 'shape', k: tools.shapeKind, sid, x0: a.x, y0: a.y, x1: b.x, y1: b.y, c: tools.color, w: tools.size });

function segOp(a, b) {
  const eraser = tools.tool === 'eraser';
  return { sid, x0: a.x, y0: a.y, x1: b.x, y1: b.y, c: eraser ? '#ffffff' : tools.color, w: eraser ? tools.size * 2 : tools.size };
}

function onDown(e) {
  if (!canDraw()) return;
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
    if (!shapeSnapshot) return;
    restore(shapeSnapshot);
    drawShape(shapeOp(shapeStart, p));
    return;
  }
  if (Math.hypot((p.x - last.x) * W, (p.y - last.y) * H) < 2) return;
  send(segOp(last, p));
  last = p;
}

function onUp(e) {
  if (drawing && tools.tool === 'shape' && shapeSnapshot) {
    restore(shapeSnapshot);
    const p = pos(e);
    if (canDraw() && Math.hypot((p.x - shapeStart.x) * W, (p.y - shapeStart.y) * H) > 3) send(shapeOp(shapeStart, p));
  }
  reset();
}

function reset() {
  drawing = false; last = null; shapeSnapshot = null; shapeStart = null;
}

export function initDrawInput() {
  const canvas = getCanvas();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  onCleared(reset);
}
