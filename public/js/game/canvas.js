// 캔버스 렌더러: 그리기 명령(선/채우기/도형)을 실제 픽셀로 그림
// 모든 클라이언트가 같은 명령을 같은 순서로 실행하므로 결과 그림이 동일함
import { $ } from '../core/dom.js';
import { on } from '../core/store.js';
import { socket } from '../core/socket.js';

let canvas, ctx;
export const W = 800, H = 600;
export const getCanvas = () => canvas;

export function clearCanvas() {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
}

function drawSeg(op) {
  ctx.strokeStyle = op.c;
  ctx.lineWidth = op.w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(op.x0 * W, op.y0 * H);
  ctx.lineTo(op.x1 * W, op.y1 * H);
  ctx.stroke();
}

export function drawShape(op) {
  const x0 = op.x0 * W, y0 = op.y0 * H, x1 = op.x1 * W, y1 = op.y1 * H;
  Object.assign(ctx, { strokeStyle: op.c, fillStyle: op.c, lineWidth: op.w, lineCap: 'round', lineJoin: 'round' });
  ctx.beginPath();
  if (op.k === 'line') { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); return; }
  const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
  if (op.k === 'rect' || op.k === 'frect') ctx.rect(x, y, w, h);
  else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  if (op.k === 'frect' || op.k === 'fcircle') ctx.fill(); else ctx.stroke();
}

/** 페인트 통: 클릭한 지점과 비슷한 색으로 이어진 영역 채우기 */
export function floodFill(op) {
  const sx = Math.min(W - 1, Math.floor(op.x * W));
  const sy = Math.min(H - 1, Math.floor(op.y * H));
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const fr = parseInt(op.c.slice(1, 3), 16), fg = parseInt(op.c.slice(3, 5), 16), fb = parseInt(op.c.slice(5, 7), 16);
  const s = (sy * W + sx) * 4;
  const tr = d[s], tg = d[s + 1], tb = d[s + 2];
  if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) < 10) return; // 이미 같은 색
  const TOL = 120; // 선 가장자리(안티앨리어싱)까지 자연스럽게 채우기 위한 허용 오차
  const seen = new Uint8Array(W * H);
  const stack = [sy * W + sx];
  seen[sy * W + sx] = 1;
  while (stack.length) {
    const p = stack.pop();
    const i = p * 4;
    d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = 255;
    const x = p % W, y = (p / W) | 0;
    const nbrs = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
    for (const n of nbrs) {
      if (n < 0 || seen[n]) continue;
      seen[n] = 1;
      const j = n * 4;
      if (Math.abs(d[j] - tr) + Math.abs(d[j + 1] - tg) + Math.abs(d[j + 2] - tb) <= TOL) stack.push(n);
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function drawOp(op) {
  if (op.t === 'fill') floodFill(op);
  else if (op.t === 'shape') drawShape(op);
  else drawSeg(op);
}

/** 스포이드: 정규화 좌표의 색을 #rrggbb 로 */
export function colorAt(x, y) {
  const px = ctx.getImageData(Math.min(W - 1, Math.floor(x * W)), Math.min(H - 1, Math.floor(y * H)), 1, 1).data;
  return `#${[px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export const snapshot = () => ctx.getImageData(0, 0, W, H);
export const restore = (img) => ctx.putImageData(img, 0, 0);
export const toImage = () => canvas.toDataURL('image/png');

export function initCanvas() {
  canvas = $('canvas');
  ctx = canvas.getContext('2d', { willReadFrequently: true });
  clearCanvas();

  socket.on('draw', drawOp);
  socket.on('clear', () => { clearCanvas(); emitCleared(); });
  socket.on('replay', (ops) => { clearCanvas(); ops.forEach(drawOp); });
  on('joined', clearCanvas);
  on('gameEnded', clearCanvas);
}

// 그리던 도중(도형 미리보기 등) 캔버스가 지워지면 입력 상태도 초기화해야 함
const clearedListeners = [];
export const onCleared = (fn) => clearedListeners.push(fn);
const emitCleared = () => clearedListeners.forEach((fn) => fn());
