// 그리기 명령(선/채우기/도형) 검증·중계, 되돌리기, 전체 지우기
const { GAME } = require('../config');
const { inUnit, isHexColor, clamp } = require('../utils');

/** 클라이언트가 보낸 그리기 명령을 검증해 안전한 형태로 변환 (잘못되면 null) */
function sanitizeOp(op) {
  if (!op || typeof op !== 'object') return null;
  const sid = String(op.sid).slice(0, 20);
  const c = isHexColor(op.c) ? op.c : '#000000';
  const w = clamp(+op.w || 4, 1, 60);
  const coords = (o) => ({ x0: +o.x0, y0: +o.y0, x1: +o.x1, y1: +o.y1 });

  if (op.t === 'fill') {
    const safe = { t: 'fill', sid, x: +op.x, y: +op.y, c };
    return inUnit(safe.x) && inUnit(safe.y) ? safe : null;
  }
  if (op.t === 'shape') {
    if (!GAME.SHAPES.includes(op.k)) return null;
    const safe = { t: 'shape', k: op.k, sid, c, w, ...coords(op) };
    return [safe.x0, safe.y0, safe.x1, safe.y1].every((v) => inUnit(v, 0.05)) ? safe : null;
  }
  const safe = { sid, c, w, ...coords(op) };
  return [safe.x0, safe.y0, safe.x1, safe.y1].every(Number.isFinite) ? safe : null;
}

module.exports = function registerDrawing({ io, socket, ctx }) {
  /** 지금 내가 그릴 수 있는 방 */
  const drawingRoom = () => {
    const { room } = ctx();
    return room && room.state === 'drawing' && room.drawerId === socket.id ? room : null;
  };

  socket.on('draw', (op) => {
    const room = drawingRoom();
    const safe = room && sanitizeOp(op);
    if (!safe || room.ops.length >= GAME.MAX_OPS) return;
    room.ops.push(safe);
    socket.to(room.code).emit('draw', safe);
  });

  socket.on('undo', () => {
    const room = drawingRoom();
    if (!room || !room.ops.length) return;
    const lastSid = room.ops[room.ops.length - 1].sid;
    room.ops = room.ops.filter((o) => o.sid !== lastSid);
    io.to(room.code).emit('replay', room.ops);
  });

  socket.on('clearCanvas', () => {
    const room = drawingRoom();
    if (!room) return;
    room.ops = [];
    if (room.ai) room.ai.image = null; // 전체 지우기는 AI 배경도 지움 (사용 횟수는 그대로)
    io.to(room.code).emit('clear');
  });
};

module.exports.sanitizeOp = sanitizeOp;
