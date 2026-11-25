// AI 그리기 실험실: 설명 → (번역·정답 노출 판정) → 이미지 생성 → 점점 선명하게 공개
import { $, esc, toast } from '../core/dom.js';
import { createReveal } from './reveal.js';

const reveal = createReveal($('stage'), {
  onProgress: (t) => { $('bar').style.width = `${t * 100}%`; },
});
const history = [];

const revealOpts = () => ({ mode: $('mode').value, duration: +$('duration').value });
const sec = (ms) => `${(ms / 1000).toFixed(1)}초`;

async function loadStatus() {
  try {
    const s = await (await fetch('/api/ai/status')).json();
    $('status').textContent = `${s.imageModel} · ${s.region} · 오늘 남은 생성 ${s.remainingToday}/${s.dailyLimit}장`;
  } catch {
    $('status').textContent = '서버에 연결할 수 없어요';
  }
}

function setLoading(on, text = 'AI가 그리는 중...') {
  $('loading').classList.toggle('hidden', !on);
  $('loadingText').textContent = text;
  $('submit').disabled = on;
}

function showResult(html, kind = '') {
  const el = $('result');
  el.className = `lab-result ${kind}`;
  el.innerHTML = html;
}

async function draw(e) {
  e.preventDefault();
  const prompt = $('prompt').value.trim();
  if (!prompt) { toast('그림 설명을 입력하세요'); return; }
  setLoading(true, '설명을 다듬고 정답 노출을 검사하는 중...');
  // 서버는 한 번에 처리하지만, 체감상 두 단계로 보여줌
  const stageTimer = setTimeout(() => $('loadingText').textContent = 'AI가 그리는 중... (5~15초)', 1500);
  try {
    const res = await fetch('/api/ai/draw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, answer: $('answer').value.trim(), style: $('style').value }),
    });
    const data = await res.json();
    if (!res.ok) {
      showResult(`<b>${esc(data.error)}</b>${data.english ? `<div class="muted small">영어 변환: ${esc(data.english)}</div>` : ''}`, 'bad');
      return;
    }
    showResult(`
      <div>✅ 통과 · 다듬기 ${sec(data.refineMs)} · 전체 ${sec(data.totalMs)}</div>
      <div class="muted small">AI에게 보낸 프롬프트: ${esc(data.english)}</div>`, 'ok');
    history.unshift({ image: data.image, prompt, answer: $('answer').value.trim() });
    renderHistory();
    await reveal.play(data.image, revealOpts());
    $('replay').disabled = false;
    $('showNow').disabled = false;
  } catch (err) {
    showResult(`<b>요청 실패: ${esc(err.message)}</b>`, 'bad');
  } finally {
    clearTimeout(stageTimer);
    setLoading(false);
    loadStatus();
  }
}

function renderHistory() {
  $('history').innerHTML = history.slice(0, 8).map((h, i) => `
    <button class="history-item" data-i="${i}" title="${esc(h.prompt)}">
      <img src="${h.image}" alt="" />
      <span>${esc(h.answer || h.prompt.slice(0, 10))}</span>
    </button>`).join('');
}

$('form').addEventListener('submit', draw);
$('replay').onclick = () => reveal.replay(revealOpts());
$('showNow').onclick = () => reveal.showNow();
$('history').addEventListener('click', (e) => {
  const item = e.target.closest('.history-item');
  if (!item) return;
  reveal.play(history[+item.dataset.i].image, revealOpts());
});

reveal.clear();
loadStatus();
