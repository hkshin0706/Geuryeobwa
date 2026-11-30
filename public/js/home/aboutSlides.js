// "그려봐란?" 발표 슬라이드 내용 (문구 수정은 이 파일만 고치면 됨)
// html 은 그대로 화면에 넣으므로 사용자 입력을 넣지 말 것. live: true 인 슬라이드는 서버 정보로 채워짐

const ARCH_SVG = `
<svg class="arch" viewBox="0 0 760 430" role="img" aria-label="시스템 구성도">
  <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" /></marker></defs>
  <g class="node user"><rect x="300" y="6" width="160" height="40" rx="10" /><text x="380" y="31">🙋 사용자 브라우저</text></g>
  <g class="node cdn"><rect x="290" y="70" width="180" height="40" rx="10" /><text x="380" y="95">CloudFront (HTTPS)</text></g>
  <rect class="vpc" x="20" y="135" width="720" height="285" rx="16" />
  <text class="label" x="36" y="158">VPC 80.80.0.0/16 (서울 ap-northeast-2)</text>
  <rect class="subnet pub" x="40" y="170" width="420" height="105" rx="12" />
  <text class="label" x="54" y="190">퍼블릭 서브넷 80.80.1.0/24 · IGW 경로</text>
  <g class="node ec2"><rect x="60" y="200" width="380" height="62" rx="10" /><text x="250" y="224">EC2 (Ubuntu) + 탄력적 IP</text><text class="sub" x="250" y="246">Nginx :80 → Node.js :3000 (Express · Socket.io · PM2)</text></g>
  <rect class="subnet priv" x="40" y="295" width="420" height="105" rx="12" />
  <text class="label" x="54" y="315">프라이빗 서브넷 80.80.11.0/24 · 80.80.12.0/24</text>
  <g class="node rds"><rect x="60" y="325" width="380" height="60" rx="10" /><text x="250" y="352">RDS for MySQL</text><text class="sub" x="250" y="372">계정 · 세션 · 전적 · 그림 기록 (3306, EC2 에서만)</text></g>
  <g class="node s3"><rect x="520" y="190" width="200" height="60" rx="10" /><text x="620" y="216">Amazon S3</text><text class="sub" x="620" y="236">내 그림 보관함 (비공개)</text></g>
  <g class="node bedrock"><rect x="520" y="300" width="200" height="70" rx="10" /><text x="620" y="326">Amazon Bedrock</text><text class="sub" x="620" y="346">Stability · Nova (us-west-2)</text></g>
  <text class="label iam" x="620" y="285">IAM 역할로 접근</text>
  <path class="link" d="M380 46 V70" marker-end="url(#arr)" />
  <path class="link" d="M380 110 V200" marker-end="url(#arr)" />
  <path class="link" d="M250 262 V325" marker-end="url(#arr)" />
  <path class="link" d="M440 222 H520" marker-end="url(#arr)" />
  <path class="link" d="M440 245 C 480 245, 480 330, 520 330" marker-end="url(#arr)" />
</svg>`;

export const SLIDES = [
  {
    title: '그려봐!',
    html: `
      <div class="cover">
        <div class="cover-logo">그려봐<span>!</span></div>
        <p class="cover-sub">실시간 그림 맞히기 게임 + ✨ AI 보충</p>
        <p class="muted">Cloud Computing 기말 프로젝트 · AWS EC2 직접 배포</p>
      </div>`,
  },
  {
    title: '어떤 서비스인가요?',
    html: `
      <ul class="points">
        <li>🎨 <b>최대 6명</b>이 한 방에서 돌아가며 출제 — 출제자가 그리면 나머지가 채팅으로 맞혀요</li>
        <li>⏱️ 턴 · 라운드 · 제한시간(30초~3분) · 힌트 공개 · 빨리 맞힐수록 높은 점수</li>
        <li>🏷️ 주제 9가지: 동물, 음식, 사물, 교통, 자연, 장소, 활동, 기념일, 클라우드</li>
        <li>🖌️ 펜 · 페인트 · 스포이드 · 도형 · 되돌리기 + 단축키, 모든 화면에 실시간 동기화</li>
        <li>👤 계정 · 레벨 · 명예의 전당, 🖼️ 내 그림 보관함 (최근 10장)</li>
        <li>📱 휴대폰으로 QR 찍고 바로 참가</li>
      </ul>`,
  },
  {
    title: '✨ AI로 보충하기',
    html: `
      <div class="flow">
        <div class="step"><b>1</b>출제자가 대충 스케치</div>
        <div class="step"><b>2</b>짧은 설명 입력<br><small>(정답 단어 금지)</small></div>
        <div class="step"><b>3</b>정답 노출 검사<br><small>서버 1차 + AI 2차</small></div>
        <div class="step"><b>4</b>AI 가 완성 그림 생성</div>
        <div class="step"><b>5</b>모두의 화면에서<br>블러가 걷히며 전환</div>
      </div>
      <ul class="points small">
        <li>그림 실력이 없어도 <b>구도 + 표현력</b>으로 좋은 문제를 낼 수 있게</li>
        <li>턴당 1번, 쓰면 출제자 점수 감소 (정답자당 +25 → +10)</li>
        <li>생성되는 동안 제한시간 정지, 늦게 와도 그림은 버리지 않음</li>
        <li>턴이 끝나면 AI 에 쓴 설명과 원본 스케치를 공개</li>
      </ul>`,
  },
  {
    title: '시스템 구성',
    html: ARCH_SVG,
  },
  {
    title: '사용한 기술',
    html: `
      <div class="tech-grid">
        <section><h4>☁️ AWS</h4><ul>
          <li><b>VPC</b> — 80.80.0.0/16, 퍼블릭/프라이빗 서브넷, IGW, 라우팅 테이블, 보안 그룹</li>
          <li><b>EC2</b> + 탄력적 IP — 서버 직접 배포</li>
          <li><b>IAM</b> — EC2 역할, 최소 권한 정책 (키 파일 없이 S3·Bedrock 접근)</li>
          <li><b>S3</b> — 그림 저장, 비공개 버킷 + 임시 서명 주소</li>
          <li><b>RDS for MySQL</b> — 계정·전적 DB, 프라이빗 서브넷</li>
          <li><b>CloudFront</b> — HTTPS 주소, 정적 파일 캐시</li>
          <li><b>Bedrock</b> — 생성형 AI (다음 장)</li>
        </ul></section>
        <section><h4>🖥️ 서버</h4><ul>
          <li>Node.js 22 · Express (REST API)</li>
          <li>Socket.io (실시간 그림·채팅·게임 진행)</li>
          <li>Nginx (리버스 프록시, WebSocket) · PM2 (자동 재시작)</li>
          <li>SQLite (로컬 개발) / MySQL (배포)</li>
        </ul></section>
        <section><h4>🎨 화면</h4><ul>
          <li>HTML Canvas — 그리기·채우기·도형 직접 구현</li>
          <li>바닐라 JavaScript (ES 모듈, 빌드 도구 없음)</li>
          <li>반응형 (PC · 휴대폰)</li>
        </ul></section>
      </div>`,
  },
  {
    title: '수업에서 배운 AWS 서비스를 이렇게 적용했어요',
    html: `
      <table class="applied">
        <thead><tr><th>서비스</th><th>이 프로젝트에서 한 일</th></tr></thead>
        <tbody>
          <tr><td><b>VPC</b></td><td>직접 만든 VPC <b>80.80.0.0/16</b> · 퍼블릭 서브넷(80.80.1.0/24, 웹 서버) · 프라이빗 서브넷 2개(DB) · 인터넷 게이트웨이 · 라우팅 테이블 · 보안 그룹. NAT 없이 "VPC만" 구성</td></tr>
          <tr><td><b>EC2</b></td><td>Ubuntu 인스턴스에 <b>직접 배포</b> (Elastic Beanstalk 대신) · 키 페어로 SSH · 탄력적 IP 로 고정 주소 · 보안 그룹은 22(내 IP)·80·443 만 허용</td></tr>
          <tr><td><b>웹 서버 운용</b></td><td>Nginx 리버스 프록시(80 → 3000, WebSocket 지원) + PM2 로 Node.js 앱 자동 재시작 · 배포 스크립트로 설치 자동화</td></tr>
          <tr><td><b>IAM</b></td><td>EC2 에 <b>IAM 역할</b>을 붙여 액세스 키 없이 S3·Bedrock 사용 · 필요한 동작만 허용하는 <b>최소 권한 정책</b> 직접 작성</td></tr>
          <tr><td><b>S3</b></td><td>내 그림 보관함 저장소 · <b>퍼블릭 액세스 차단</b> + 서버가 만든 10분짜리 서명 주소로만 조회 · 계정당 10장 자동 정리</td></tr>
          <tr><td><b>RDS</b></td><td>MySQL 로 계정·세션·전적·그림 기록 관리 · <b>프라이빗 서브넷</b> + DB 서브넷 그룹 · EC2 보안 그룹에서만 3306 접속 · 마스터 암호는 Secrets Manager 관리</td></tr>
          <tr><td><b>CloudFront</b></td><td>EC2 앞에 배포해 도메인 없이 <b>HTTPS 주소</b> 제공 · 게임/API 는 캐시 끔, 정적 파일만 캐시 · WebSocket 통과</td></tr>
          <tr class="extra"><td><b>Bedrock</b> ✨</td><td><b>수업 외 추가</b> — "AI로 보충하기" 기능 때문에 사용 (다음 장)</td></tr>
        </tbody>
      </table>`,
  },
  {
    title: 'Amazon Bedrock — 수업 밖에서 추가로 써 본 서비스',
    html: `
      <p class="lead"><b>Bedrock 이란?</b> 여러 회사의 생성형 AI 모델을 <b>API 한 번 호출</b>로 쓸 수 있게 해 주는 AWS 완전관리형 서비스.
        GPU 서버를 직접 띄우지 않고, 쓴 만큼만 과금되며, 권한은 IAM 으로 관리.</p>
      <p class="lead why"><b>왜 추가했나?</b> "✨ AI로 보충하기"는 출제자의 <b>스케치를 완성된 그림으로 바꿔 줄 이미지 AI</b>가 필요한 기능.
        AWS 안에서 바로 쓸 수 있고, EC2 에 붙인 IAM 역할 그대로 권한을 줄 수 있어서 Bedrock 을 선택.</p>
      <div class="tech-grid two">
        <section><h4>🖼️ Stability AI · Control Sketch</h4><ul>
          <li>스케치 + 설명 → 스케치 구도를 따른 완성 그림</li>
          <li>장당 약 $0.07 → 하루 생성 한도 5장으로 비용 보호</li>
          <li>최초 1회 AWS Marketplace 구독 필요했음</li>
        </ul></section>
        <section><h4>💬 Amazon Nova Micro</h4><ul>
          <li>설명 → 영어 프롬프트 번역 (정답을 모르는 상태로)</li>
          <li>정답의 다른 이름(영어명·별칭) 조회 → 서버가 노출 검사</li>
          <li>호출당 1원도 안 되는 저렴한 텍스트 모델</li>
        </ul></section>
      </div>
      <ul class="points small">
        <li>📅 모델 수명주기: 처음 고른 이미지 모델들이 Legacy/지원 종료라 호출 불가 → 사용 가능한 모델을 직접 조회해서 교체</li>
        <li>🌎 리전별 응답 차이: 같은 요청이 us-east-1 약 3초, us-west-2 약 1초 → 리전 변경</li>
      </ul>`,
  },
  {
    title: '보안과 비용',
    html: `
      <div class="tech-grid two">
        <section><h4>🔒 보안</h4><ul>
          <li>비밀번호 scrypt + 사용자별 솔트, 로그인 토큰 30일 만료</li>
          <li>RDS 는 프라이빗 서브넷, EC2 보안 그룹에서만 3306 허용 · TLS 연결</li>
          <li>RDS 마스터 암호는 <b>Secrets Manager</b> 가 생성·보관, 앱이 IAM 역할로 읽음 (코드·파일에 암호 없음)</li>
          <li>EC2 는 22(내 IP) · 80 · 443 만, Node 3000 은 외부 차단</li>
          <li>S3 비공개 + 10분 서명 주소, 본인 그림만 조회</li>
          <li>EC2 는 액세스 키 대신 IAM 역할</li>
          <li>요청 횟수 제한, 입력 검증, XSS 방지, 랜덤 계정 ID</li>
        </ul></section>
        <section><h4>💰 비용</h4><ul>
          <li>NAT 게이트웨이 없는 구성 ("VPC만")</li>
          <li>AI 하루 5장 한도, 반려·실패는 과금 전에 차단</li>
          <li>프리 티어 범위 인스턴스 · 단일 AZ RDS</li>
          <li>발표 후 CloudFront → RDS → EC2·EIP → S3 → VPC 순서로 정리</li>
        </ul></section>
      </div>`,
  },
  {
    title: '지금 이 서버',
    live: true,
    html: '<div id="aboutLive" class="live-grid"><p class="muted">불러오는 중...</p></div>',
  },
  {
    title: '어려웠던 점 · 배운 점',
    html: `
      <ul class="points">
        <li>🔁 <b>실시간 동기화</b> — 그리기 명령을 좌표 0~1 로 맞춰 모든 화면이 같은 그림을 그리게, 중간 입장·되돌리기까지</li>
        <li>⏳ <b>AI 지연</b> — 생성이 16~40초 → 그동안 타이머 정지, 늦게 도착해도 적용</li>
        <li>🕵️ <b>AI 심판의 착각</b> — 설명을 같이 보여주면 설명 속 단어를 정답 이름으로 착각 → 정답만 보여주고 서버가 판정</li>
        <li>💸 <b>클라우드 비용</b> — 지우지 않은 퍼블릭 IP 로 요금이 나와 보고 리소스 정리의 중요성을 체감</li>
      </ul>`,
  },
  {
    title: '시연',
    html: `
      <div class="cover">
        <div class="cover-logo small">직접 해 볼까요?</div>
        <p class="cover-sub">휴대폰으로 QR 을 찍고 같이 참가해 주세요 📱</p>
        <button class="btn primary big" data-about-action="start">▶ 시연 시작</button>
      </div>`,
  },
];
