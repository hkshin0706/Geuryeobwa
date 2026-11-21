// 명예의 전당 (홈 화면에 들어올 때마다 갱신)
import { $, esc, mount } from '../core/dom.js';
import { on } from '../core/store.js';
import { api } from '../core/api.js';

const cardHTML = `
  <div class="card leader-card">
    <div class="card-head">
      <h2 class="card-title">🏆 명예의 전당</h2>
      <span class="muted small">로그인하면 레벨이 기록돼요</span>
    </div>
    <ol id="leaderboard" class="leaderboard"></ol>
  </div>`;

async function load() {
  try {
    const list = await api('/api/leaderboard');
    $('leaderboard').innerHTML = list.length
      ? list.map((u) => `<li><span class="lv">Lv.${u.level}</span><span class="lname">${esc(u.nickname)}</span><span class="lmeta">${u.xp} XP · ${u.wins}승</span></li>`).join('')
      : '<li class="empty">아직 기록이 없어요. 로그인하고 첫 기록을 남겨보세요!</li>';
  } catch { /* ignore */ }
}

export function initLeaderboard() {
  mount('leaderboardSlot', cardHTML);
  on('screen', (s) => { if (s === 'home') load(); });
  load();
}
