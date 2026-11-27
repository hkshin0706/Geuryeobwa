// Socket.io 연결 설정: 인증 미들웨어 + 기능별 핸들러 등록
const db = require('../db');
const { rooms, listPublicRooms } = require('../game/rooms');
const registerLobby = require('./lobby');
const registerDrawing = require('./drawing');
const registerChat = require('./chat');
const registerAi = require('./ai');
const registerGallery = require('./gallery');

/**
 * @param {import('socket.io').Server} io
 * @param {ReturnType<import('../game/engine')>} engine
 */
module.exports = function registerSocket(io, engine) {
  // 로그인 토큰이 있으면 유저 연결
  io.use(async (socket, next) => {
    try {
      const user = await db.userByToken(socket.handshake.auth?.token);
      socket.data.userId = user?.id ?? null;
    } catch (e) {
      console.error('[db] 소켓 인증 실패(게스트로 연결)', e.message);
      socket.data.userId = null;
    }
    next();
  });

  io.on('connection', (socket) => {
    // 핸들러에서 공통으로 쓰는 "내 방 / 내 플레이어" 조회
    const ctx = () => {
      const room = rooms.get(socket.data.roomCode);
      const player = room?.players.find((p) => p.id === socket.id);
      return { room, player };
    };

    socket.join('lobby');
    socket.emit('roomList', listPublicRooms());

    registerLobby({ io, socket, engine, ctx });
    registerDrawing({ io, socket, engine, ctx });
    registerChat({ io, socket, engine, ctx });
    registerAi({ io, socket, engine, ctx });
    registerGallery({ io, socket, engine, ctx });

    socket.on('disconnect', () => engine.leaveRoom(socket));
  });
};
