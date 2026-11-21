// 채팅(정답 입력 포함)과 이모지 리액션
const { GAME } = require('../config');
const { clean, normalize } = require('../utils');

/** player[key] 기준으로 interval(ms) 안에 다시 호출되면 true */
function tooFast(player, key, interval) {
  const now = Date.now();
  if (player[key] && now - player[key] < interval) return true;
  player[key] = now;
  return false;
}

module.exports = function registerChat({ io, socket, engine, ctx }) {
  socket.on('chat', (raw) => {
    const { room, player } = ctx();
    const text = clean(raw, 60);
    if (!room || !player || !text) return;
    if (tooFast(player, 'lastChat', GAME.CHAT_INTERVAL)) {
      return socket.emit('chat', { kind: 'hint', text: '조금 천천히 입력해 주세요!' });
    }

    if (room.state === 'drawing') {
      if (socket.id === room.drawerId) {
        if (normalize(text).includes(normalize(room.word))) {
          return socket.emit('chat', { kind: 'hint', text: '정답을 채팅으로 말할 수 없어요!' });
        }
      } else if (player.guessed) {
        // 이미 맞힌 사람의 채팅은 맞힌 사람/출제자에게만 보임
        room.players
          .filter((p) => p.guessed || p.id === room.drawerId)
          .forEach((t) => io.to(t.id).emit('chat', { kind: 'guessed', name: player.name, text }));
        return;
      } else {
        return engine.handleGuess(room, player, text);
      }
    }
    io.to(room.code).emit('chat', { kind: 'user', name: player.name, text });
  });

  socket.on('react', (emoji) => {
    const { room, player } = ctx();
    if (!room || !player || !GAME.REACTIONS.includes(emoji)) return;
    if (tooFast(player, 'lastReact', GAME.REACT_INTERVAL)) return;
    io.to(room.code).emit('react', { id: socket.id, emoji });
  });
};
