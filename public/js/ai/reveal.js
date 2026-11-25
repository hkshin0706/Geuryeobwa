// 이미지를 점점 선명하게 공개하는 연출 (블러 / 모자이크). 게임에서도 재사용
const MOSAIC_STEPS = [6, 9, 13, 18, 26, 36, 52, 76, 110, 0]; // 0 = 원본

const loadImage = (src) => new Promise((resolve, reject) => {
  const el = new Image();
  el.onload = () => resolve(el);
  el.onerror = reject;
  el.src = src;
});

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onProgress?: (t:number) => void, onDone?: () => void }} [hooks]
 */
export function createReveal(canvas, hooks = {}) {
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  const offCtx = off.getContext('2d');
  let img = null, raf = 0, start = 0, duration = 20000, mode = 'blur';

  function clear() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawBlur(t) {
    const W = canvas.width, H = canvas.height;
    const px = 28 * (1 - t) ** 1.7; // 처음엔 아주 흐리게, 끝으로 갈수록 빠르게 선명
    clear();
    if (px > 0.3) {
      ctx.filter = `blur(${px}px)`;
      const pad = px * 2; // 가장자리가 하얗게 번지지 않도록 살짝 크게
      ctx.drawImage(img, -pad, -pad, W + pad * 2, H + pad * 2);
      ctx.filter = 'none';
    } else {
      ctx.drawImage(img, 0, 0, W, H);
    }
  }

  function drawMosaic(t) {
    const W = canvas.width, H = canvas.height;
    const n = MOSAIC_STEPS[Math.min(MOSAIC_STEPS.length - 1, Math.floor(t * MOSAIC_STEPS.length))];
    clear();
    if (!n) { ctx.drawImage(img, 0, 0, W, H); return; }
    off.width = n; off.height = n;
    offCtx.drawImage(img, 0, 0, n, n);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, n, n, 0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
  }

  function draw(t) {
    if (!img) return;
    (mode === 'mosaic' ? drawMosaic : drawBlur)(t);
    hooks.onProgress?.(t);
  }

  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    draw(t);
    if (t < 1) raf = requestAnimationFrame(frame);
    else hooks.onDone?.();
  }

  return {
    /** 이미지 로드 후 처음부터 공개 시작 */
    async play(src, opts = {}) {
      cancelAnimationFrame(raf);
      mode = opts.mode || mode;
      duration = opts.duration || duration;
      img = await loadImage(src);
      start = performance.now();
      raf = requestAnimationFrame(frame);
    },
    replay(opts = {}) {
      if (!img) return;
      cancelAnimationFrame(raf);
      mode = opts.mode || mode;
      duration = opts.duration || duration;
      start = performance.now();
      raf = requestAnimationFrame(frame);
    },
    showNow() { cancelAnimationFrame(raf); draw(1); hooks.onDone?.(); },
    /** 특정 진행도(0~1)로 바로 그리기 — 게임에서 서버 시간에 맞춰 모두 같은 단계로 보이게 할 때 사용 */
    async drawAt(t, src, opts = {}) {
      if (src) img = await loadImage(src);
      mode = opts.mode || mode;
      draw(Math.min(1, Math.max(0, t)));
    },
    stop() { cancelAnimationFrame(raf); },
    clear,
  };
}
