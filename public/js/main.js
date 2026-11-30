// 앱 진입점: 화면 레이아웃을 붙이고 각 기능 모듈을 초기화
import { mount } from './core/dom.js';
import { initModals } from './core/modal.js';
import { initSoundToggles } from './core/soundToggle.js';

import { homeTemplate } from './home/homeView.js';
import { initProfile } from './home/profile.js';
import { initAuth } from './home/auth.js';
import { initRooms } from './home/rooms.js';
import { initLeaderboard } from './home/leaderboard.js';
import { initMyDrawings } from './home/myDrawings.js';
import { initAbout } from './home/about.js';

import { gameTemplate, initGameView } from './game/gameView.js';
import { initCanvas } from './game/canvas.js';
import { initToolbar } from './game/toolbar.js';
import { initDrawInput } from './game/drawInput.js';
import { initAiFill } from './game/aiFill.js';
import { initPlayers } from './game/players.js';
import { initTopbar } from './game/topbar.js';
import { initOverlay } from './game/overlay.js';
import { initChat } from './game/chat.js';
import { initReactions } from './game/reactions.js';
import { initGallery } from './game/gallery.js';
import { initInvite } from './game/invite.js';
import { initGameEvents } from './game/gameEvents.js';

// 1) 화면 레이아웃
mount('app', homeTemplate + gameTemplate);

// 2) 공통
initModals();
initSoundToggles();

// 3) 홈 기능
initProfile();
initAuth();
initRooms();
initLeaderboard();

// 4) 게임 기능 (canvas → toolbar → drawInput 순서 중요)
initGameView();
initCanvas();
initToolbar();
initDrawInput();
initAiFill();
initPlayers();
initTopbar();
initOverlay();
initChat();
initReactions();
initGallery();
initMyDrawings(); // 갤러리의 그림 뷰어를 같이 씀
initAbout();      // "그려봐란?" 발표 패널
initInvite();
initGameEvents();
