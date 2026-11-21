// 앱 전역 상태 + 이벤트 버스 (모듈끼리 직접 참조하지 않고 이벤트로 통신)
export const store = {
  me: null,            // 내 socket id
  room: null,          // 서버에서 받은 방 상태
  clockOffset: 0,      // 서버시간 - 클라이언트시간
  choices: [],         // 내가 고를 제시어 후보
  customOpen: false,   // 제시어 직접 입력창 열림 여부
  lastResult: null,    // 직전 턴 결과
  lastRanking: null,   // 직전 게임 순위
  lastXp: null,        // 직전 게임 XP 결과
  gallery: [],         // 이번 게임 그림들
  account: null,       // 로그인 계정
  guestName: '',       // 게스트 닉네임
};

const bus = new EventTarget();
/** 이벤트 구독: on('render', fn) */
export const on = (type, fn) => bus.addEventListener(type, (e) => fn(e.detail));
/** 이벤트 발행: emit('render') */
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

export const myName = () => (store.account ? store.account.nickname : store.guestName);
export const amDrawer = () => !!store.room && store.room.drawerId === store.me;
export const canDraw = () => !!store.room && store.room.state === 'drawing' && amDrawer();
