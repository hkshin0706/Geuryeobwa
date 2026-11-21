// DOM 헬퍼
import { emit } from './store.js';

export const $ = (id) => document.getElementById(id);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 화면 전환: show('home') | show('game') */
export function show(screen) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === screen));
  emit('screen', screen);
}

let toastTimer;
export function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

const AVATAR_COLORS = ['#ff6b4a', '#3bb6a4', '#ffb627', '#7a6cf0', '#f05fa3', '#4aa3ff', '#8bc34a', '#ff8f3d', '#9c6b4a', '#26a69a'];
/** 이름별 고정 아바타 색 */
export function colorFor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const avatarHTML = (name, cls = 'avatar') =>
  `<span class="${cls}" style="background:${colorFor(name)}">${esc([...String(name)][0] || '?')}</span>`;

/** HTML 문자열을 특정 요소 안에 넣기 */
export function mount(target, html) {
  const el = typeof target === 'string' ? $(target) : target;
  el.insertAdjacentHTML('beforeend', html);
  return el;
}
