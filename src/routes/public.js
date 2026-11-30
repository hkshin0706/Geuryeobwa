// 공개 API: /health, /api/leaderboard, /api/lan-ip
const express = require('express');
const db = require('../db');
const { PORT } = require('../config');
const { rooms } = require('../game/rooms');
const { lanIp, serverInfo } = require('../services/system');
const storage = require('../services/storage');
const ah = require('../middleware/asyncHandler');

const router = express.Router();
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

router.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() }));

router.get('/api/leaderboard', ah(async (req, res) => res.json(await db.leaderboard(10))));

// "그려봐란?" 발표 패널의 실시간 서버 정보 (공개해도 되는 값만: 인스턴스 ID·공인 IP·DB 주소 제외)
router.get('/api/about', (req, res) => {
  const { ec2, uptime, node } = serverInfo();
  const list = [...rooms.values()];
  res.json({
    ec2: ec2 && { instanceType: ec2.instanceType, az: ec2.az, region: ec2.az?.replace(/[a-z]$/, ''), localIp: ec2.localIp },
    viaCloudFront: Boolean(req.headers['x-amz-cf-id'] || req.headers['cloudfront-viewer-address']),
    https: req.secure || req.headers['cloudfront-forwarded-proto'] === 'https' || req.headers['x-forwarded-proto'] === 'https',
    db: db.kind,
    storage: storage.useS3 ? 'Amazon S3 (비공개 버킷)' : '로컬 폴더',
    rooms: list.length,
    players: list.reduce((n, r) => n + r.players.length, 0),
    uptime,
    node,
  });
});

// localhost로 열었을 때 초대 QR에 쓸 사설 IPv4 (배포 서버에서는 내부 IP를 노출하지 않음)
router.get('/api/lan-ip', (req, res) => {
  if (!LOCAL_HOSTS.includes(req.hostname)) return res.json({ ip: null });
  res.json({ ip: lanIp(), port: PORT });
});

module.exports = router;
