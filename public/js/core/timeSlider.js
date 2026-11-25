// 제한시간 슬라이더 (방 만들기 / 대기실 설정 공용). 범위는 서버 config.GAME.DRAW_TIME 과 같게 유지
export const DRAW_TIME = { min: 30, max: 180, step: 10, default: 120 };

const fmt = (sec) => {
  const m = Math.floor(sec / 60), s = sec % 60;
  if (!m) return `${s}초`;
  return s ? `${m}분 ${s}초` : `${m}분`;
};

/** attrs: input 에 붙일 속성 문자열 (id 나 data-set 등) */
export function timeSliderHTML(attrs, value = DRAW_TIME.default) {
  const { min, max, step } = DRAW_TIME;
  return `
    <span class="time-slider">
      <input type="range" ${attrs} min="${min}" max="${max}" step="${step}" value="${value}" />
      <output>${fmt(+value)}</output>
    </span>`;
}

/** 드래그하는 동안 옆 숫자 갱신 (값 전송은 놓을 때 'change' 로) */
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.matches?.('.time-slider input')) el.nextElementSibling.textContent = fmt(+el.value);
});

export const formatTime = fmt;
