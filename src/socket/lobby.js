// 방 만들기/참가/나가기, 설정 변경, 게임 시작, 제시어 선택
const { rooms, createRoom, sanitizeSettings, listPublicRooms } = require('../game/rooms');
const { clean } = require('../utils');

module.exports = function registerLobby({ socket, engine, ctx }) {
  const needName = (name) => !name && !socket.data.userId;

  socket.on('createRoom', ({ name, settings, title } = {}) => {
    name = clean(name, 12);
    if (needName(name)) return socket.emit('errorMsg', '닉네임을 입력하세요.');
    engine.leaveRoom(socket);
    engine.joinRoom(socket, createRoom(socket.id, settings, { title }), name);
  });

  socket.on('joinRoom', ({ code, name } = {}) => {
    name = clean(name, 12);
    code = clean(code, 5).toUpperCase();
    if (needName(name)) return socket.emit('errorMsg', '닉네임을 입력하세요.');
    const room = rooms.get(code);
    if (!room) return socket.emit('errorMsg', '존재하지 않는 방입니다.');
    if (socket.data.roomCode === code) return;
    engine.leaveRoom(socket);
    engine.joinRoom(socket, room, name);
  });

  socket.on('leaveRoom', () => {
    engine.leaveRoom(socket);
    socket.join('lobby');
    socket.emit('roomList', listPublicRooms());
  });

  socket.on('updateSettings', (s = {}) => {
    const { room } = ctx();
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    const { isPublic, ...rest } = s; // 공개 여부는 생성 시에만
    room.settings = sanitizeSettings(rest, room.settings);
    engine.broadcastState(room);
  });

  socket.on('startGame', () => {
    const { room } = ctx();
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    if (room.players.length < 2) return socket.emit('errorMsg', '2명 이상 있어야 시작할 수 있어요.');
    engine.startGame(room);
  });

  // word: 후보 단어(string) 또는 { custom: '직접 입력한 단어' }
  socket.on('chooseWord', (word) => {
    const { room } = ctx();
    if (!room || room.drawerId !== socket.id || room.state !== 'choosing') return;
    if (word && typeof word === 'object') {
      const custom = clean(word.custom, 12);
      if (!custom || !/[\p{L}\p{N}]/u.test(custom)) return socket.emit('errorMsg', '제시어를 1~12자로 입력하세요.');
      return engine.chooseWord(room, custom, true);
    }
    engine.chooseWord(room, word);
  });
};
