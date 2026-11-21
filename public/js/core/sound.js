/* 효과음: 오디오 파일 없이 Web Audio API로 직접 합성 */
export const Sound = (() => {
  let ctx = null;
  let muted = false;
  try { muted = localStorage.getItem('muted') === '1'; } catch { /* ignore */ }

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // 브라우저 정책상 첫 사용자 입력 이후에만 소리가 나므로 미리 깨워둠
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => ac(), { once: true, capture: true }));

  // freq: 시작 주파수, to: 끝 주파수(슬라이드), dur: 길이(초), type: 파형, vol: 볼륨, at: 지연(초)
  function tone({ freq, to, dur = 0.15, type = 'sine', vol = 0.2, at = 0 }) {
    const a = ac();
    if (!a || muted) return;
    const t = a.currentTime + at;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  const N = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G4: 392 };

  const sounds = {
    // 정답 (내가 맞힘): 밝은 상승 3음
    correct() { [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => tone({ freq: f, dur: 0.18, type: 'triangle', vol: 0.22, at: i * 0.07 })); },
    // 다른 사람이 정답
    otherCorrect() { tone({ freq: N.E5, dur: 0.12, type: 'triangle', vol: 0.15 }); tone({ freq: N.A5, dur: 0.16, type: 'triangle', vol: 0.15, at: 0.08 }); },
    // 오답/일반 채팅
    chat() { tone({ freq: 700, dur: 0.05, type: 'sine', vol: 0.06 }); },
    // 턴 시작
    turnStart() { tone({ freq: 300, to: 900, dur: 0.25, type: 'sine', vol: 0.15 }); },
    // 내 차례 (단어 고르기)
    myTurn() { [N.G4, N.C5, N.E5].forEach((f, i) => tone({ freq: f, dur: 0.14, type: 'square', vol: 0.08, at: i * 0.1 })); },
    // 남은 시간 째깍
    tick(last) { tone({ freq: last ? 1200 : 900, dur: 0.05, type: 'square', vol: last ? 0.1 : 0.06 }); },
    // 시간 종료
    timeUp() { tone({ freq: 400, to: 150, dur: 0.4, type: 'sawtooth', vol: 0.1 }); },
    // 리액션
    pop() { tone({ freq: 500 + Math.random() * 400, to: 1200, dur: 0.08, type: 'sine', vol: 0.08 }); },
    // 입장
    join() { tone({ freq: N.D5, dur: 0.08, vol: 0.08 }); tone({ freq: N.G5, dur: 0.1, vol: 0.08, at: 0.06 }); },
    // 게임 종료 팡파레
    fanfare() {
      [[N.C5, 0], [N.E5, 0.12], [N.G5, 0.24], [N.C6, 0.36], [N.G5, 0.52], [N.C6, 0.64]].forEach(([f, at], i) =>
        tone({ freq: f, dur: i === 5 ? 0.6 : 0.16, type: 'triangle', vol: 0.2, at }));
      tone({ freq: N.E6, dur: 0.6, type: 'sine', vol: 0.08, at: 0.64 });
    },
    // 레벨업
    levelUp() { [N.C5, N.E5, N.G5, N.C6, N.E6].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'square', vol: 0.07, at: i * 0.06 })); },
    // 버튼 클릭
    click() { tone({ freq: 600, dur: 0.03, type: 'sine', vol: 0.05 }); },
  };

  return {
    play(name, ...args) { try { sounds[name]?.(...args); } catch { /* ignore */ } },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('muted', muted ? '1' : '0'); } catch { /* ignore */ }
      if (!muted) sounds.click();
      return muted;
    },
  };
})();
