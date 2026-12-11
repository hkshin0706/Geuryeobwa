# 🖍️ 그려봐!

친구가 그린 그림을 누구보다 빨리 맞히는 **실시간 멀티플레이 그림 맞히기 게임**입니다.
한성대학교 2026-2 클라우드 컴퓨팅 프로젝트 — 직접 만든 VPC 안의 AWS EC2에 직접 배포하고, RDS · S3 · CloudFront · Bedrock으로 확장.

## 주요 기능

- **실시간 멀티플레이** (최대 6명): 방 만들기 / 방 코드·초대 링크·QR로 참가, 공개 방 목록
- **그리기 도구**: 펜, 페인트 통(채우기), 스포이드, 도형(직선·사각형·원, 팝오버 메뉴), 지우개, 되돌리기, 사용자 지정 색
- **게임 진행**: 라운드(= 모두 한 번씩 출제), 제시어 3개 중 선택 또는 직접 지정, 시간 경과에 따른 힌트, 남은 시간 비례 점수
- **재미 요소**: 이모지 리액션 파티클, 정답 폭죽 이펙트, Web Audio로 합성한 효과음, 게임 종료 후 그림 갤러리(PNG 저장)
- **✨ AI로 보충하기**: 출제자의 스케치 + 짧은 설명을 Amazon Bedrock(Stability AI Control Sketch)이 완성 그림으로 바꿔 줌. 턴당 1회, 정답 노출은 서버 + AI 심판(Nova Micro)이 검사, 하루 생성 한도로 비용 보호
- **계정 & 레벨**: 회원가입/로그인(게스트 플레이 가능), 점수 기반 XP·레벨, 명예의 전당
- **내 그림 보관함**: 로그인한 출제자의 그림을 Amazon S3(비공개 버킷)에 계정당 최근 10장 저장, 서명 주소로만 조회
- **발표 패널** (홈 → "그려봐란?"): 서비스 소개·시스템 구성 슬라이드 + 지금 접속한 서버의 실제 정보(EC2, VPC 내부 IP, DB 종류)
- **관리자 대시보드** (`/admin`): 실시간 접속·방 현황, 회원/게임 통계, 서버 리소스, EC2 인스턴스 메타데이터

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 서버 | Node.js 22, Express, Socket.io |
| DB | MySQL (Amazon RDS, 배포) / SQLite (Node 내장 `node:sqlite`, 로컬 개발) — `DB_HOST` 유무로 자동 선택 |
| 클라이언트 | Vanilla JS (ES 모듈, 빌드 도구 없음), HTML Canvas, Web Audio API |
| 인프라 | 자체 VPC `80.80.0.0/16`, EC2 (Ubuntu 24.04, t3.micro) + 탄력적 IP, Nginx 리버스 프록시, PM2 |
| AWS 관리형 | RDS for MySQL, S3, CloudFront, Secrets Manager, IAM 역할, Bedrock |

## 아키텍처

```
          사용자 브라우저 (PC·휴대폰)
                    │  HTTPS
         ┌──────────┴──────────┐
         │   Amazon CloudFront  │  HTTPS 주소 · WebSocket 통과
         └──────────┬──────────┘
            Internet Gateway
┌─ VPC 80.80.0.0/16 (ap-northeast-2) ┴──────────────────────┐
│  Public Subnet 80.80.1.0/24 (2a) ── 0.0.0.0/0 → IGW       │
│   EC2 + Elastic IP ─ Nginx :80 ──▶ Node.js :3000 (PM2)    │
│   SG: 22(내 IP), 80, 443                                  │
│                    │ 3306 (웹 SG 에서만)                    │
│  Private Subnet 80.80.11.0/24 (2a) · 80.80.12.0/24 (2b)   │
│   RDS for MySQL — 계정·세션·전적·그림 기록 (퍼블릭 액세스 X) │
└───────────────────────────────────────────────────────────┘
  EC2 ──IAM 역할──▶ S3 (내 그림, 비공개) · Bedrock (AI 보충)
                    · Secrets Manager (RDS 마스터 암호)
```

## 로컬 실행

```bash
npm install
npm start          # http://localhost:3000
```

AWS 설정 없이 실행하면 DB는 SQLite(`data/game.db`), 그림 저장은 로컬 폴더(`data/drawings`)를 자동으로 사용합니다.
관리자 비밀번호, RDS·S3·Bedrock 설정은 `.env` 파일에 넣습니다 (`.env.example` 참고, `.env`는 git에 포함되지 않음).

## 배포

[DEPLOY.md](DEPLOY.md) 참고 — VPC 생성부터 EC2, Nginx, PM2, RDS, S3, CloudFront, Bedrock 설정과 리소스 정리까지 단계별 가이드.
실제 배포 화면과 게임 실행 화면 캡처는 [docs/screenshots](docs/screenshots)에 있습니다.

## 프로젝트 구조

기능별로 모듈을 나눴습니다. 새 기능은 해당 폴더에 모듈을 추가하고 진입점(`server.js`, `public/js/main.js`)에서 등록만 하면 됩니다.

```
server.js                  서버 진입점 (Express + Socket.io 조립만)
src/
  config.js                환경변수(.env), 게임/인증 상수
  utils.js                 공통 유틸 (입력 정리, 셔플 등)
  db/                      index(MySQL/SQLite 선택) · mysql · sqlite — 스키마·쿼리, 비밀번호 해시, 레벨 계산
  game/
    words.js               카테고리별 제시어
    rooms.js               방 저장소, 설정 검증, 상태 직렬화
    engine.js              턴/라운드 진행, 정답 판정, 점수, XP 지급
  socket/
    index.js               소켓 인증 + 핸들러 등록
    lobby.js               방 생성/참가/설정/시작, 제시어 선택
    drawing.js             그리기 명령 검증·중계, 되돌리기
    chat.js                채팅(정답 입력), 리액션
    ai.js                  ✨ AI로 보충하기 요청·결과 중계
    gallery.js             턴 종료 시 출제자 그림을 내 그림 보관함(S3)에 저장
  routes/
    auth.js                회원가입/로그인/로그아웃/닉네임 API
    public.js              헬스체크, 명예의 전당, LAN IP
    admin.js               관리자 페이지·통계 API
    ai.js                  AI 그리기 실험실 API
    drawings.js            내 그림 보관함 API
  middleware/              인증(Bearer/Basic), 요청 제한, async 핸들러
  services/
    bedrock.js             Amazon Bedrock 호출 (Stability, Nova)
    aiQuota.js             하루 AI 생성 한도
    storage.js             그림 저장소 (S3 / 로컬 폴더)
    system.js              사설 IP, EC2 메타데이터, 리소스 정보
    romanize.js            정답 노출 검사용 한글 → 로마자 변환
    svg.js                 AI가 만든 SVG 정리 (위험 요소·정답 글자 제거)

public/
  index.html               빈 껍데기 (#app, #modals)
  js/main.js               클라이언트 진입점: 레이아웃 마운트 + 모듈 초기화
  js/core/                 상태·이벤트 버스, 소켓, API, 모달, DOM, 효과음
  js/home/                 홈 화면: 프로필, 로그인, 방 목록/생성/참가, 명예의 전당,
                           내 그림 보관함, 발표 패널(aboutSlides.js)
  js/ai/                   AI 실험실 화면, AI 그림 공개 효과
  js/game/                 게임 화면: 캔버스, 입력, 툴바, 플레이어, 오버레이,
                           채팅, 리액션, 이펙트, 갤러리, 초대, AI 보충, 소켓 이벤트
  css/                     base · components · home · game · toolbar · effects · gallery

private/admin.html         관리자 대시보드 (인증 후 제공)
deploy/                    EC2 설치 스크립트, Nginx 설정
docs/screenshots/          AWS 리소스 실제 배포 화면, 게임 실행 화면 캡처
```

클라이언트 모듈끼리는 `core/store.js`의 이벤트 버스(`on` / `emit`)로 통신합니다.
예: 서버에서 방 상태가 오면 `gameEvents.js`가 `emit('render')` → 플레이어 목록·오버레이·툴바·타이머가 각자 다시 그림.
