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

```
server.js        게임 서버 (방/턴/점수, 계정 API, 관리자 API)
db.js            SQLite 스키마와 쿼리, 레벨 계산
words.js         카테고리별 제시어
public/          클라이언트 (index.html, app.js, sound.js, style.css)
private/         관리자 대시보드 (인증 후 제공)
deploy/          EC2 설치 스크립트, Nginx 설정
```
