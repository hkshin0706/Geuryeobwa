// 효과음 켜기/끄기 버튼 (여러 화면의 버튼을 함께 동기화)
import { Sound } from './sound.js';

const buttons = new Set();
const render = () => buttons.forEach((b) => { b.textContent = Sound.muted ? '🔇' : '🔊'; });

/** 버튼 HTML (어느 화면에서든 사용) */
export const soundButtonHTML = (extraClass = '') =>
  `<button class="icon-btn ${extraClass}" data-sound-toggle title="효과음 켜기/끄기" aria-label="효과음">🔊</button>`;

export function initSoundToggles() {
  document.querySelectorAll('[data-sound-toggle]').forEach((b) => {
    buttons.add(b);
    b.addEventListener('click', () => { Sound.toggle(); render(); });
  });
  render();
}
