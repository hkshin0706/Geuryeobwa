// Socket.io 연결 (연결할 때마다 저장된 로그인 토큰을 함께 보냄)
import { storage } from './storage.js';

/* global io */
export const socket = io({ auth: (cb) => cb({ token: storage.get('token') || '' }) });

/** 로그인/로그아웃 후 새 토큰으로 다시 연결 */
export function reconnect() {
  socket.disconnect();
  socket.connect();
}
