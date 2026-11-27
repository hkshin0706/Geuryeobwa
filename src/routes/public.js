// 공개 API: /health, /api/leaderboard, /api/lan-ip
const express = require('express');
const db = require('../db');
const { PORT } = require('../config');
const { rooms } = require('../game/rooms');
const { lanIp } = require('../services/system');
const ah = require('../middleware/asyncHandler');

const router = express.Router();
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

router.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() }));

router.get('/api/leaderboard', ah(async (req, res) => res.json(await db.leaderboard(10))));

// localhost로 열었을 때 초대 QR에 쓸 사설 IPv4 (배포 서버에서는 내부 IP를 노출하지 않음)
router.get('/api/lan-ip', (req, res) => {
  if (!LOCAL_HOSTS.includes(req.hostname)) return res.json({ ip: null });
  res.json({ ip: lanIp(), port: PORT });
});

module.exports = router;
