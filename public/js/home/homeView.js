// 홈 화면 레이아웃: 각 영역(slot)은 해당 기능 모듈이 채움
import { soundButtonHTML } from '../core/soundToggle.js';

export const homeTemplate = `
  <section id="home" class="screen active">
    <div id="profileSlot"></div>
    ${soundButtonHTML('sound-btn')}

    <div class="home-wrap">
      <h1 class="logo">그려봐<span>!</span></h1>
      <p class="tagline">친구가 그린 그림, 누구보다 빨리 맞혀보세요 🖍️</p>
      <div id="aboutSlot" class="about-slot"></div>
      <div id="roomListSlot"></div>
      <div id="homeActionsSlot"></div>
      <div id="leaderboardSlot"></div>
    </div>
  </section>`;
