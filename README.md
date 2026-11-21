# 🖍️ 그려봐!

친구가 그린 그림을 누구보다 빨리 맞히는 **실시간 멀티플레이 그림 맞히기 게임**입니다.
한성대학교 2026-2 클라우드 컴퓨팅 프로젝트 — AWS EC2 직접 배포.

## 주요 기능

- **실시간 멀티플레이** (최대 6명): 방 만들기 / 방 코드·초대 링크·QR로 참가, 공개 방 목록
- **그리기 도구**: 펜, 페인트 통(채우기), 스포이드, 도형(직선·사각형·원, 팝오버 메뉴), 지우개, 되돌리기, 사용자 지정 색
- **게임 진행**: 라운드(= 모두 한 번씩 출제), 제시어 3개 중 선택 또는 직접 지정, 시간 경과에 따른 힌트, 남은 시간 비례 점수
- **재미 요소**: 이모지 리액션 파티클, 정답 폭죽 이펙트, Web Audio로 합성한 효과음, 게임 종료 후 그림 갤러리(PNG 저장)
- **계정 & 레벨**: 회원가입/로그인(게스트 플레이 가능), 점수 기반 XP·레벨, 명예의 전당
- **관리자 대시보드** (`/admin`): 실시간 접속·방 현황, 회원/게임 통계, 서버 리소스, EC2 인스턴스 메타데이터

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 서버 | Node.js 22, Express, Socket.io |
| DB | SQLite (Node 내장 `node:sqlite`) |
| 클라이언트 | Vanilla JS, HTML Canvas, Web Audio API |
| 인프라 | AWS EC2 (Ubuntu), 자체 VPC `10.10.0.0/16`, Nginx 리버스 프록시, PM2 |

## 아키텍처

```
Internet ─ Internet Gateway ─┐
┌─ VPC 10.10.0.0/16 ─────────┴──────────────────────┐
│  Public Subnet 10.10.1.0/24                       │
│   EC2 ─ Nginx :80 ──▶ Node.js :3000 (PM2)         │
│          └ WebSocket 업그레이드 프록시              │
│        └ SQLite (data/game.db)                    │
│   Security Group: 22(내 IP), 80, 443 + Elastic IP │
└───────────────────────────────────────────────────┘
```

## 로컬 실행

```bash
npm install
npm start          # http://localhost:3000
```

관리자 비밀번호는 프로젝트 루트의 `.env` 파일에 설정합니다 (git에는 포함되지 않음).

```
ADMIN_PASSWORD=원하는비밀번호
```

## 배포

[DEPLOY.md](DEPLOY.md) 참고 — VPC 생성부터 EC2, Nginx, PM2 설정까지 단계별 가이드.

## 프로젝트 구조

기능별로 모듈을 나눴습니다. 새 기능은 해당 폴더에 모듈을 추가하고 진입점(`server.js`, `public/js/main.js`)에서 등록만 하면 됩니다.

```
server.js                  서버 진입점 (Express + Socket.io 조립만)
src/
  config.js                환경변수(.env), 게임/인증 상수
  utils.js                 공통 유틸 (입력 정리, 셔플 등)
  db.js                    SQLite 스키마·쿼리, 비밀번호 해시, 레벨 계산
  game/
    words.js               카테고리별 제시어
    rooms.js               방 저장소, 설정 검증, 상태 직렬화
    engine.js              턴/라운드 진행, 정답 판정, 점수, XP 지급
  socket/
    index.js               소켓 인증 + 핸들러 등록
    lobby.js               방 생성/참가/설정/시작, 제시어 선택
    drawing.js             그리기 명령 검증·중계, 되돌리기
    chat.js                채팅(정답 입력), 리액션
  routes/
    auth.js                회원가입/로그인/로그아웃/닉네임 API
    public.js              헬스체크, 명예의 전당, LAN IP
    admin.js               관리자 페이지·통계 API
  middleware/              인증(Bearer/Basic), 요청 제한
  services/system.js       사설 IP, EC2 메타데이터, 리소스 정보

public/
  index.html               빈 껍데기 (#app, #modals)
  js/main.js               클라이언트 진입점: 레이아웃 마운트 + 모듈 초기화
  js/core/                 상태·이벤트 버스, 소켓, API, 모달, DOM, 효과음
  js/home/                 홈 화면: 프로필, 로그인, 방 목록/생성/참가, 명예의 전당
  js/game/                 게임 화면: 캔버스, 입력, 툴바, 플레이어, 오버레이,
                           채팅, 리액션, 이펙트, 갤러리, 초대, 소켓 이벤트
  css/                     base · components · home · game · toolbar · effects · gallery

private/admin.html         관리자 대시보드 (인증 후 제공)
deploy/                    EC2 설치 스크립트, Nginx 설정
```

클라이언트 모듈끼리는 `core/store.js`의 이벤트 버스(`on` / `emit`)로 통신합니다.
예: 서버에서 방 상태가 오면 `gameEvents.js`가 `emit('render')` → 플레이어 목록·오버레이·툴바·타이머가 각자 다시 그림.
