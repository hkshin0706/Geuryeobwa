// 관리자: /admin 페이지, /api/admin/stats
const path = require('path');
const express = require('express');
const db = require('../db');
const { ROOT } = require('../config');
const { rooms } = require('../game/rooms');
const { serverInfo } = require('../services/system');
const { requireAdmin } = require('../middleware/auth');
const ah = require('../middleware/asyncHandler');

/** @param {import('socket.io').Server} io */
module.exports = function adminRouter(io) {
  const router = express.Router();

  router.get('/admin', requireAdmin, (req, res) => res.sendFile(path.join(ROOT, 'private', 'admin.html')));

  router.get('/api/admin/stats', requireAdmin, ah(async (req, res) => {
    const list = [...rooms.values()];
    res.json({
      server: serverInfo(),
      live: {
        connections: io.engine.clientsCount,
        rooms: list.length,
        players: list.reduce((n, r) => n + r.players.length, 0),
        roomList: list.map((r) => ({
          code: r.code, state: r.state, round: r.round, totalRounds: r.settings.rounds,
          category: r.settings.category, isPublic: r.settings.isPublic,
          players: r.players.map((p) => ({ name: p.name, score: p.score, member: !!p.userId, host: p.id === r.hostId, drawer: p.id === r.drawerId })),
        })),
      },
      db: await db.stats(),
    });
  }));

  return router;
};
