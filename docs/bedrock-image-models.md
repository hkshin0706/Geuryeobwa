# Bedrock 이미지 모델 조사 결과 (2026-11-21)

`bedrock:ListFoundationModels`로 12개 리전을 직접 조회한 결과입니다 (출력 형식 = 이미지).

## 결론

**글자만 넣으면 그림을 만들어 주는 모델(text-to-image)은 전부 Legacy** → 최근 30일 사용 이력이 없는 계정은 호출 불가.

| 모델 | 상태 | 비고 |
|---|---|---|
| `stability.stable-image-core-v1:1` | LEGACY | 호출 시 "marked by provider as Legacy" 거부 |
| `stability.stable-image-ultra-v1:1` | LEGACY | 〃 |
| `stability.sd3-5-large-v1:0` | LEGACY | 〃 |
| `amazon.nova-canvas-v1:0` | EOL (2026-09-30) | 목록에도 없음 |

**ACTIVE 인 이미지 모델은 Stability AI 의 "편집 도구"뿐** — 전부 **입력 이미지가 필요**하고, `us.` 교차 리전 추론 프로필로만 호출 (us-east-1 / us-east-2 / us-west-2).

| 모델 | 하는 일 | 게임 활용 가능성 |
|---|---|---|
| `stable-image-control-sketch-v1:0` | **대충 그린 스케치 + 설명 → 완성된 그림** | ⭐ 높음 |
| `stable-image-control-structure-v1:0` | 이미지의 구도 유지 + 설명 → 새 그림 | 중간 |
| `stable-image-style-guide-v1:0` | 참고 이미지의 화풍으로 새 그림 | 낮음 |
| `stable-style-transfer-v1:0` | 화풍 바꾸기 | 낮음 |
| inpaint / outpaint / erase-object / search-replace / search-recolor / remove-background | 부분 수정·확장·삭제·배경 제거 | 낮음 |
| conservative / creative / fast-upscale | 해상도 키우기 | 없음 |

## 💡 아이디어: "AI 보정 그리기"

`control-sketch` 를 쓰면 원래 아이디어(표현력 게임)를 이렇게 바꿀 수 있음:

1. 출제자가 캔버스에 **대충** 스케치 (졸라맨·동그라미 수준이면 충분)
2. 출제자가 **짧은 설명**을 씀 (정답 단어 금지 — 지금 만든 AI 심판 그대로 사용)
3. AI 가 스케치의 구도 + 설명으로 **멋진 그림**을 완성
4. 다른 사람들은 그 그림이 **점점 선명해지는 것**을 보며 맞힘 (지금 만든 블러/모자이크 연출 그대로 사용)

→ 그림 실력이 없어도 "구도 + 표현력"으로 좋은 문제를 낼 수 있음. 기존 캔버스·심판·공개 연출 코드를 거의 그대로 재사용.

### 👍 채택 방향: 기존 그리기 + "✨ AI로 보충하기" 버튼 (사용자 제안)

별도 모드 대신, 평소처럼 그리다가 버튼을 누르면 **현재 캔버스 그림 + 짧은 설명 → control-sketch → 완성 그림으로 덮어쓰기**.
맞히는 사람 화면에서는 원래 그림이 AI 그림으로 서서히 바뀌는 연출.

**확정 규칙 (2026-11-21)**
- **턴당 1회**만 사용 가능 (서버에서 `room.aiUsed` 로 막음, 버튼은 사용 후 비활성화)
- **점수 감점**: 현재 출제자는 정답자 1명당 +25 → AI 를 쓴 턴에는 **+10** (`config.GAME.DRAWER_BONUS_AI`, 조정 가능)
  - 맞히는 사람 점수는 그대로 (AI 그림이라고 맞히는 사람이 손해 볼 이유는 없음)
  - 채팅에 "✨ 출제자가 AI 보충을 사용했어요 (출제자 점수 감소)" 안내
- 미정: AI 그림 위에 계속 그릴 수 있는지 (기본안: AI 그림을 배경으로 깔고 그 위에 계속 그리기 허용)
순서: IAM 두 줄 추가 → 단가 확인 → 실험실에 캔버스 + 보충 버튼으로 품질 확인 → 괜찮으면 게임 연결.

## 테스트하려면 필요한 것

`bedrock-local` IAM 정책 Resource 에 두 줄 추가:

```json
"arn:aws:bedrock:*::foundation-model/stability.*",
"arn:aws:bedrock:*:*:inference-profile/us.stability.*"
```

## 결과 (2026-11-25)

- IAM 두 줄 + AWS Marketplace 구독(Stability AI Image Services) 후 호출 성공
- 단가 **$0.07/장** (Marketplace 표기), 속도 첫 호출 43초 → 게임 안에서 약 16초 (심판 포함)
- 품질 좋음: 스케치 구도를 그대로 따르고 설명대로 배경까지 채움
- 게임에 연결 완료: `src/socket/ai.js`, `public/js/game/aiFill.js`, 캔버스 AI 배경 + 3초 전환 (`public/js/game/canvas.js`)
