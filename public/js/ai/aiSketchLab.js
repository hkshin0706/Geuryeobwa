// ✨ AI로 보충하기 실험실: 캔버스 스케치 + 설명 → Stability Control Sketch → 원래 그림에서 AI 그림으로 전환
import { $, esc, toast } from '../core/dom.js';

const COLORS = ['#222222', '#ffffff', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#6d4c41', '#f48fb1'];
const MORPH_MS = 3000;

const sketch = $('sketch');
const sctx = sketch.getContext('2d');
const stage = $('stage');
const gctx = stage.getContext('2d');
const history = [];
const undoStack = [];
let color = COLORS[0];
let erasing = false;
let last = null; // { before: ImageBitmap 대신 ImageData, after: Image }

// ---------- 스케치 캔버스 ----------
function resetCanvas() {
  sctx.fillStyle = '#fff';
  sctx.fillRect(0, 0, sketch.width, sketch.height);
}
resetCanvas();

$('colors').innerHTML = COLORS.map((c) => `<button type="button" class="swatch" data-c="${c}" style="background:${c}"></button>`).join('');
const markColor = () => document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', !erasing && b.dataset.c === color));
markColor();
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('.swatch');
  if (!b) return;
  color = b.dataset.c; erasing = false;
  $('eraser').classList.remove('active');
  markColor();
});
$('eraser').onclick = () => { erasing = !erasing; $('eraser').classList.toggle('active', erasing); markColor(); };
$('clear').onclick = () => { pushUndo(); resetCanvas(); };
$('undo').onclick = () => { const img = undoStack.pop(); if (img) sctx.putImageData(img, 0, 0); };

function pushUndo() {
  undoStack.push(sctx.getImageData(0, 0, sketch.width, sketch.height));
  if (undoStack.length > 30) undoStack.shift();
}

const pos = (e) => {
  const r = sketch.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (sketch.width / r.width), y: (e.clientY - r.top) * (sketch.height / r.height) };
};
let drawing = null;
sketch.addEventListener('pointerdown', (e) => {
  sketch.setPointerCapture(e.pointerId);
  pushUndo();
  drawing = pos(e);
  stroke(drawing, drawing);
});
sketch.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const p = pos(e);
  stroke(drawing, p);
  drawing = p;
});
['pointerup', 'pointercancel'].forEach((t) => sketch.addEventListener(t, () => { drawing = null; }));

function stroke(a, b) {
  sctx.strokeStyle = erasing ? '#fff' : color;
  sctx.lineWidth = +$('size').value * (erasing ? 2 : 1);
  sctx.lineCap = 'round';
  sctx.lineJoin = 'round';
  sctx.beginPath();
  sctx.moveTo(a.x, a.y);
  sctx.lineTo(b.x, b.y);
  sctx.stroke();
}

// ---------- 전환 연출: 원래 그림 → AI 그림 (블러 걷히며 교차) ----------
function morph(beforeUrl, afterImg) {
  const before = new Image();
  before.src = beforeUrl;
  const start = performance.now();
  return new Promise((resolve) => {
    const frame = (now) => {
      const t = Math.min(1, (now - start) / MORPH_MS);
      const e = t * t * (3 - 2 * t);
      gctx.filter = 'none';
      gctx.globalAlpha = 1;
      gctx.drawImage(before, 0, 0, stage.width, stage.height);
      gctx.filter = `blur(${(1 - e) * 16}px)`;
      gctx.globalAlpha = e;
      gctx.drawImage(afterImg, 0, 0, stage.width, stage.height);
      gctx.filter = 'none';
      gctx.globalAlpha = 1;
      if (t < 1) requestAnimationFrame(frame); else resolve();
    };
    before.onload = () => requestAnimationFrame(frame);
  });
}

const loadImage = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });

// ---------- 요청 ----------
function showResult(html, kind) {
  const el = $('result');
  el.className = `lab-result ${kind}`;
  el.innerHTML = html;
}

$('strength').oninput = () => { $('strengthVal').textContent = $('strength').value; };

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const prompt = $('prompt').value.trim();
  if (!prompt) { toast('무엇을 그렸는지 짧게 설명해 주세요'); return; }
  const before = sketch.toDataURL('image/png');
  $('loading').classList.remove('hidden');
  $('submit').disabled = true;
  try {
    const res = await fetch('/api/ai/sketch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: before, prompt, answer: $('answer').value.trim(),
        style: $('style').value, strength: +$('strength').value,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showResult(`<b>${esc(data.error)}</b>${data.english ? `<div class="muted small">영어 변환: ${esc(data.english)}</div>` : ''}`, 'bad');
      return;
    }
    showResult(`<div>✅ ${(data.totalMs / 1000).toFixed(1)}초 · 오늘 남은 생성 ${data.remainingToday}장</div>
      <div class="muted small">AI에게 보낸 프롬프트: ${esc(data.english)}</div>`, 'ok');
    const after = await loadImage(data.image);
    $('loading').classList.add('hidden');
    last = { before, after };
    history.unshift({ before, image: data.image, prompt });
    renderHistory();
    await morph(before, after);
    $('replay').disabled = false;
  } catch (err) {
    showResult(`<b>요청 실패: ${esc(err.message)}</b>`, 'bad');
  } finally {
    $('loading').classList.add('hidden');
    $('submit').disabled = false;
  }
});

$('replay').onclick = () => last && morph(last.before, last.after);

function renderHistory() {
  $('history').innerHTML = history.slice(0, 8).map((h, i) => `
    <button class="history-item" data-i="${i}" title="${esc(h.prompt)}">
      <img src="${h.image}" alt="" /><span>${esc(h.prompt.slice(0, 12))}</span>
    </button>`).join('');
}
$('history').addEventListener('click', async (e) => {
  const item = e.target.closest('.history-item');
  if (!item) return;
  const h = history[+item.dataset.i];
  last = { before: h.before, after: await loadImage(h.image) };
  morph(last.before, last.after);
});
