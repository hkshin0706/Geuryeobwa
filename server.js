// 그려봐! 서버 진입점: Express + Socket.io 조립만 담당
process.removeAllListeners('warning'); // node:sqlite ExperimentalWarning 숨김
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const config = require('./src/config');
const createEngine = require('./src/game/engine');
const registerSocket = require('./src/socket');
const authRoutes = require('./src/routes/auth');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');
const aiRoutes = require('./src/routes/ai');
const drawingRoutes = require('./src/routes/drawings');
const storage = require('./src/services/storage');

const app = express();
const server = http.createServer(app);
// 1.5MB: ✨ AI 보충 요청에 캔버스 PNG 가 실려 옴 (그 외 메시지는 핸들러에서 크기 검증)
const io = new Server(server, { maxHttpBufferSize: 1.5e6 });

app.set('trust proxy', 'loopback'); // Nginx 뒤에서 실제 접속 IP로 요청 제한
app.use('/api/ai/sketch', express.json({ limit: '1.5mb' })); // 스케치 이미지 업로드만 크게 허용
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(config.ROOT, 'public')));
app.use(publicRoutes);
app.use('/api', authRoutes);
app.use('/api', drawingRoutes);
app.use('/api/ai', aiRoutes);
app.use(adminRoutes(io));

registerSocket(io, createEngine(io));

server.listen(config.PORT, () => {
  console.log(`그려봐! 서버 실행 중: http://localhost:${config.PORT}`);
  console.log(`그림 저장소: ${storage.describe()}`);
  console.log(`관리자 페이지: http://localhost:${config.PORT}/admin  (아이디: admin / 비밀번호: ${config.ADMIN_PASSWORD_FROM_ENV ? '.env 의 ADMIN_PASSWORD' : config.ADMIN_PASSWORD})`);
});
