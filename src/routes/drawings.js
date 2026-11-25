// 내 그림 보관함 API: GET /api/me/drawings  (S3 임시 주소 포함)
const express = require('express');
const db = require('../db');
const { STORAGE } = require('../config');
const { requireUser } = require('../middleware/auth');
const storage = require('../services/storage');

const router = express.Router();

router.get('/me/drawings', requireUser, async (req, res) => {
  try {
    const rows = db.userDrawings(req.user.id, STORAGE.KEEP_PER_USER);
    const drawings = await Promise.all(rows.map(async (d) => ({
      id: d.id,
      word: d.word,
      aiUsed: !!d.ai_used,
      aiPrompt: d.ai_prompt || null,
      guessed: d.guessed,
      guessers: d.guessers,
      createdAt: d.created_at,
      url: await storage.viewUrl(d.file_key),
      sketchUrl: d.sketch_key ? await storage.viewUrl(d.sketch_key) : null, // AI 보충 전 원본
    })));
    res.json({ drawings: drawings.filter((d) => d.url), storage: storage.useS3 ? 's3' : 'local' });
  } catch (e) {
    console.error('[drawings]', e.name, e.message);
    res.status(502).json({ error: '그림을 불러오지 못했어요.' });
  }
});

module.exports = router;
