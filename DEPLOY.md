# 그려봐! — AWS EC2 배포 가이드

> 과제 조건: **직접 만든 VPC (10.10.0.0/16)** + **EC2 직접 배포**
> 리전은 **서울 (ap-northeast-2)** 기준입니다.

## 전체 구조

```
                      Internet
                         │
                ┌────────┴────────┐
                │ Internet Gateway │  cc-igw
                └────────┬────────┘
┌─ VPC  cc-vpc  10.10.0.0/16 ─────────────────────────────┐
│                        │                                 │
│  ┌─ Public Subnet  10.10.1.0/24 (ap-northeast-2a) ────┐  │
│  │   Route: 0.0.0.0/0 → cc-igw                        │  │
│  │                                                     │  │
│  │   EC2 (Ubuntu 24.04, t2.micro/t3.micro)            │  │
│  │    ├─ Nginx :80  ──proxy──▶  Node.js :3000 (PM2)   │  │
│  │    └─ Security Group: 22(내 IP), 80, 443           │  │
│  │   + Elastic IP                                      │  │
│  └─────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────┘
```

---

## 1. VPC 만들기

VPC 콘솔 → **VPC 생성** → **VPC만** 선택
| 항목 | 값 |
|---|---|
| 이름 | `cc-vpc` |
| IPv4 CIDR | **`10.10.0.0/16`** ← A 등급 조건 |

생성 후 VPC 선택 → 작업 → **VPC 설정 편집** → **DNS 호스트 이름 활성화** 체크

## 2. 서브넷 만들기

서브넷 → **서브넷 생성**
| 항목 | 값 |
|---|---|
| VPC | `cc-vpc` |
| 이름 | `cc-public-a` |
| 가용 영역 | `ap-northeast-2a` |
| CIDR | `10.10.1.0/24` |

생성 후 서브넷 선택 → 작업 → **서브넷 설정 편집** → **퍼블릭 IPv4 주소 자동 할당** 체크

## 3. 인터넷 게이트웨이

인터넷 게이트웨이 → 생성 (`cc-igw`) → 작업 → **VPC에 연결** → `cc-vpc`

## 4. 라우팅 테이블

라우팅 테이블 → 생성 (`cc-public-rt`, VPC: `cc-vpc`)
- **라우팅 편집** → 추가: 대상 `0.0.0.0/0` → 대상 `인터넷 게이트웨이(cc-igw)`
- **서브넷 연결 편집** → `cc-public-a` 연결

## 5. 보안 그룹

EC2 → 보안 그룹 → 생성 (`cc-web-sg`, VPC: `cc-vpc`)
| 유형 | 포트 | 소스 |
|---|---|---|
| SSH | 22 | **내 IP** |
| HTTP | 80 | 0.0.0.0/0 |
| HTTPS | 443 | 0.0.0.0/0 (HTTPS 적용 시) |

> 3000 포트는 열지 않습니다. 외부 요청은 Nginx(80)만 받고 Node는 내부에서만 접근합니다.

## 6. EC2 인스턴스 시작

| 항목 | 값 |
|---|---|
| 이름 | `geuryeobwa-server` |
| AMI | Ubuntu Server 24.04 LTS |
| 유형 | t2.micro 또는 t3.micro (프리 티어) |
| 키 페어 | 기존 `my-key` 사용 (또는 새로 생성) |
| 네트워크 설정 → 편집 | VPC `cc-vpc`, 서브넷 `cc-public-a`, 퍼블릭 IP 자동 할당 **활성화**, 보안 그룹 `cc-web-sg` |

## 7. 탄력적 IP (Elastic IP)

EC2 → 탄력적 IP → **할당** → 작업 → **연결** → 인스턴스 `geuryeobwa-server`
→ 이 IP가 시연 주소가 됩니다. (인스턴스를 껐다 켜도 안 바뀜)

## 8. 코드 업로드 & 실행

### 방법 A — GitHub에서 받기 (추천)

비공개 저장소면 EC2에서 clone할 때 GitHub 인증이 필요합니다. GitHub → Settings → Developer settings → **Fine-grained token** (해당 저장소 Contents: Read-only)을 만들어 비밀번호 대신 입력하세요.

```powershell
# 키 파일 권한 정리 (최초 1회)
icacls .\my-key.pem /inheritance:r /grant:r "$($env:USERNAME):R"
# .env 는 git에 없으므로 따로 업로드
scp -i .\my-key.pem .env ubuntu@<탄력적IP>:~/geuryeobwa.env
ssh -i .\my-key.pem ubuntu@<탄력적IP>
```

EC2 안에서:

```bash
git clone https://github.com/hkshin0706/CloudComputing.git ~/geuryeobwa
mv ~/geuryeobwa.env ~/geuryeobwa/.env
cd ~/geuryeobwa && bash deploy/setup.sh
```

수정 후 재배포 (PC에서 `git push` 한 뒤):

```bash
ssh -i .\my-key.pem ubuntu@<탄력적IP> "cd ~/geuryeobwa && git pull && npm install --omit=dev && pm2 restart geuryeobwa"
```

### 방법 B — 압축해서 직접 올리기

Windows PowerShell에서 (프로젝트 폴더 `C:\CloudComputing`):

```powershell
# 키 파일 권한 정리 (최초 1회, 'Permissions too open' 오류 방지)
icacls .\my-key.pem /inheritance:r /grant:r "$($env:USERNAME):R"

# node_modules, 키 파일 제외하고 압축 후 업로드
tar --exclude=node_modules --exclude=*.pem --exclude=.claude --exclude=data -czf app.tgz package.json package-lock.json .env server.js src public private deploy
scp -i .\my-key.pem app.tgz ubuntu@<탄력적IP>:~

# 접속
ssh -i .\my-key.pem ubuntu@<탄력적IP>
```

EC2 안에서:

```bash
mkdir -p ~/geuryeobwa && tar -xzf ~/app.tgz -C ~/geuryeobwa
cd ~/geuryeobwa
bash deploy/setup.sh
```

브라우저에서 `http://<탄력적IP>` 접속 → 완료 🎉

### 코드 수정 후 재배포

```powershell
tar --exclude=node_modules --exclude=*.pem --exclude=.claude --exclude=data -czf app.tgz package.json package-lock.json .env server.js src public private deploy
scp -i .\my-key.pem app.tgz ubuntu@<탄력적IP>:~
ssh -i .\my-key.pem ubuntu@<탄력적IP> "tar -xzf ~/app.tgz -C ~/geuryeobwa && cd ~/geuryeobwa && npm install --omit=dev && pm2 restart geuryeobwa"
```

---

## 관리자 페이지 & DB

- 관리자 페이지: `http://<탄력적IP>/admin` → 아이디 `admin`, 비밀번호는 프로젝트의 `.env` 파일의 `ADMIN_PASSWORD` (로컬과 동일). `.env`는 배포 압축에 포함되고 git에는 올라가지 않습니다.
- EC2에서 실행하면 관리자 페이지에 **인스턴스 ID / 가용 영역 / VPC 내부 IP(10.10.1.x)** 가 표시됩니다 → 발표 캡처용으로 좋아요.
- 회원/게임 기록 DB: `~/geuryeobwa/data/game.db` (SQLite). 재배포해도 `data/`는 덮어쓰지 않으므로 기록이 유지됩니다.
- 백업: `scp -i .\my-key.pem ubuntu@<탄력적IP>:~/geuryeobwa/data/game.db .`

## 내 그림 보관함 (Amazon S3)

로그인한 출제자의 그림을 턴이 끝날 때 S3 에 저장, 계정당 **최근 10장** 유지 (오래된 건 S3·DB 에서 같이 삭제). 프로필 카드 🖼️ 버튼으로 보기.

- 파일: S3 `drawings/{계정ID}/{시각}.jpg` / 정보(제시어, AI 사용 여부, 파일 위치): SQLite `drawings` 표
- 버킷은 **비공개**. 볼 때만 서버가 10분짜리 임시 주소(presigned URL)를 만들어 줌
- `.env` 에 `S3_BUCKET` 이 없으면 로컬 `data/drawings/` 폴더에 저장 (개발용)

1. S3 콘솔 → **버킷 만들기**: 리전 **아시아 태평양(서울) ap-northeast-2**, 이름 예 `geuryeobwa-drawings-1234` (전 세계에서 유일해야 함), **모든 퍼블릭 액세스 차단: 켬** (기본값 그대로)
2. `.env` 에 추가:
   ```
   S3_BUCKET=geuryeobwa-drawings-1234
   S3_REGION=ap-northeast-2
   ```
3. IAM 정책(아래 AI 정책과 같은 사용자/역할)에 Statement 추가 — 버킷 이름만 바꾸기:
   ```json
   {
     "Effect": "Allow",
     "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
     "Resource": "arn:aws:s3:::geuryeobwa-drawings-1234/drawings/*"
   }
   ```
4. 서버 시작 로그에 `그림 저장소: S3 s3://...` 가 나오면 성공

비용: 사람당 10장 × 약 100KB → 사실상 0원. 과제 끝나면 버킷 비우고 삭제.

## AI 그리기 (AWS Bedrock)

### ✨ AI로 보충하기 (게임 기능)

- 출제자가 그리다가 ✨ 버튼 → 짧은 설명 입력 → 지금 캔버스 + 설명을 **Stability AI Control Sketch** (`us.stability.stable-image-control-sketch-v1:0`, us-west-2) 로 보내 완성 그림으로 바꿈. 맞히는 사람 화면은 3초간 블러가 걷히며 전환
- 규칙: **턴당 1회**, 사용한 턴은 출제자 점수 정답자당 +25 → **+10**, 설명에 정답이 있으면 AI 심판(Nova Micro)이 반려 (반려·실패는 과금 없음)
- 속도/비용: 약 15초, **장당 $0.07**. 하루 한도 `AI_DAILY_IMAGE_LIMIT` (기본 5장 = 최대 $0.35/일)
- 최초 1회 **AWS Marketplace 구독** 필요 (Stability AI Image Services, 구독료 없음·사용량 과금). 이미 구독함 (2026-11-25)
- 테스트 페이지: `/lab/ai-sketch.html`

### (참고) AI 그리기 실험실

- **그림: SVG 모드** — 텍스트 모델 **Amazon Nova 2 Lite** (`us.amazon.nova-2-lite-v1:0`) 가 SVG 벡터 그림을 직접 그림 (4~5초)
  - 이미지 모델은 사용 불가: Nova Canvas 는 2026-09-30 EOL, Stability AI 모델(Core/Ultra/SD3.5)은 제공사가 Legacy 로 지정해 신규 계정 호출 불가 (2026-11 확인)
  - 모델 비교(Micro/Lite/Pro/2 Lite) 결과 Nova 2 Lite 가 SVG 품질이 가장 좋았음. Premier 는 EOL
- **AI 심판**(번역 + 정답 노출 판정): **Amazon Nova Micro** (`us.amazon.nova-micro-v1:0`)
  - AI 는 정답의 이름 목록만 제공, 반려 판정은 서버가 직접(설명에 그 이름/로마자 표기가 있는지 검사)
- 모델은 `.env` 의 `BEDROCK_SVG_MODEL`, `BEDROCK_TEXT_MODEL` 로 변경 가능. 이미지 모델이 다시 열리면 `AI_DRAW_MODE=image`
- 하루 생성 한도: `AI_DAILY_IMAGE_LIMIT` (기본 5)

최소 권한 IAM 정책 (로컬 테스트용 IAM 사용자 / EC2 IAM 역할 공통):

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "bedrock:InvokeModel",
    "Resource": [
      "arn:aws:bedrock:*::foundation-model/amazon.nova-*",
      "arn:aws:bedrock:*:*:inference-profile/us.amazon.nova-*",
      "arn:aws:bedrock:*::foundation-model/stability.*",
      "arn:aws:bedrock:*:*:inference-profile/us.stability.*"
    ]
  }]
}
```

> Marketplace 구독은 계정 단위라 이미 끝났으므로 EC2 역할에는 `aws-marketplace:*` 권한이 필요 없음.

- 로컬: `.env` 에 `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (git 에 안 올라감)
- **EC2: 키를 쓰지 말고** 위 정책(+ S3 Statement)을 가진 IAM 역할을 인스턴스에 연결 (배포 전 `.env` 에서 AWS 키 두 줄 삭제, `S3_BUCKET` 은 그대로)
- 테스트 페이지: `/lab/ai-draw.html`

## 9. (선택) 도메인 + HTTPS

1. 무료/저가 도메인 구입 후 A 레코드 → 탄력적 IP
2. `deploy/nginx.conf`의 `server_name _;` → `server_name 내도메인;`
3. EC2에서:
   ```bash
   sudo apt-get install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d 내도메인
   ```

## 유용한 명령어 (EC2)

| 명령 | 설명 |
|---|---|
| `pm2 status` | 앱 상태 |
| `pm2 logs geuryeobwa` | 실시간 로그 |
| `pm2 restart geuryeobwa` | 재시작 |
| `curl localhost/health` | 헬스 체크 |
| `sudo tail -f /var/log/nginx/access.log` | 접속 로그 |

## 발표 자료에 넣으면 좋은 캡처

- [ ] VPC 상세 화면 (CIDR **10.10.0.0/16** 보이게)
- [ ] 서브넷 / 라우팅 테이블 (0.0.0.0/0 → IGW)
- [ ] 보안 그룹 인바운드 규칙
- [ ] EC2 인스턴스 상세 (VPC, 서브넷, 탄력적 IP)
- [ ] `pm2 status`, `nginx -t` 터미널 화면
- [ ] 브라우저 주소창에 탄력적 IP/도메인이 보이는 게임 화면

## 비용 주의

- 프리 티어라도 **탄력적 IP는 인스턴스에 연결 안 돼 있으면 과금**, 퍼블릭 IPv4도 시간당 소액 과금됩니다.
- 발표·채점 끝나면 인스턴스 종료 + 탄력적 IP 해제하세요.
