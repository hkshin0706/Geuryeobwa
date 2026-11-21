// 시각 효과: 이모지 파티클, 폭죽(confetti), 카드 강조
import { $ } from '../core/dom.js';

/** (x, y) 화면 좌표에서 이모지가 위로 튀어 오르며 사라짐 */
export function spawnParticles(x, y, emoji, count = 6) {
  const layer = $('fxLayer');
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'particle';
    el.textContent = emoji;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    const dx = 20 + Math.random() * 90;
    const dy = -(50 + Math.random() * 110);
    const rot = (Math.random() - 0.5) * 80;
    const scale = 0.7 + Math.random() * 0.8;
    el.animate([
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.3}px), calc(-50% + ${dy * 0.3}px)) scale(${scale})`, opacity: 1, offset: 0.2 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot}deg) scale(${scale * 0.8})`, opacity: 0 },
    ], { duration: 900 + Math.random() * 600, delay: i * 40, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' })
      .onfinish = () => el.remove();
  }
}

/** (x, y) 화면 좌표에서 폭죽 */
export function confettiAt(x, y, opts = {}) {
  if (!window.confetti) return;
  window.confetti({ particleCount: 60, spread: 70, startVelocity: 35, origin: { x: x / innerWidth, y: y / innerHeight }, zIndex: 40, ...opts });
}

/** 게임 종료 축포 (양옆에서 1.5초) */
export function celebrate() {
  if (!window.confetti) return;
  const end = Date.now() + 1500;
  (function frame() {
    window.confetti({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, zIndex: 40 });
    window.confetti({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, zIndex: 40 });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

/** 요소를 잠깐 튀게 강조 */
export function pulse(el) {
  el.classList.remove('pulse');
  void el.offsetWidth; // 애니메이션 재시작
  el.classList.add('pulse');
}
