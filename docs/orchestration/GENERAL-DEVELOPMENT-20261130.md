# 일반 개발 오케스트레이션 확장 결과

날짜: 2026-11-30 (한국). 상태: **CODE_VERIFIED_AI5_INSTALL_PENDING**.

## 보존한 변경
- Draft PR [#35](https://github.com/breadday/CherryPulse-KR-01/pull/35).
- 검증·설치 코드 SHA: `7d9172d0fb5f6eca041a29eba9ac1cebd203cb86`.
- 기반: 기존 AI5 설치 코드 `675b57df47ba54e409e050ec890717e6df3d1e69`.
- 일반 실행기: `tools/github_inbox/general.py`.
- 계약·설치·복구: [GITHUB-INBOX-GENERAL.md](../GITHUB-INBOX-GENERAL.md).

v4 작업은 소유자의 일반 한국어 지시와 수정/참조 파일, 기준 branch/SHA, 고정 검사 ID를 받는다.
구현 JSON → 격리 검사 → 별도 정적 검토 → 필요 시 한 차례 수정 → 결과 문서/Draft PR을 연결했다.
총 구현은 최대 2회, 검토는 최대 2회다. 실패/불확실성을 성공으로 승격하지 않는다.
직접 셸 명령·새 의존성·수신기 자체/워크플로/인증/운영 자료 수정은 이 프로필에서 처리하지 않는다.

단계별 SQLite 선점과 결과를 보존하며 중단된 모델 단계는 재호출하지 않는다.
게시 오류는 저장된 ready로 같은 Git 객체/branch/PR을 대조해 재개한다.
댓글 서버 반영 후 응답/조회 지연까지 완전한 단일 댓글을 보장한다고 주장하지 않는다.

## 검증 근거

| 검사 | 실제 결과 | 한계 |
|---|---|---|
| 로컬 Python 3.12 표준 unittest | 84 통과 | 기존 56 + 신규 28; AI/GitHub/Docker 대역 |
| Windows/Ubuntu 전달함 CI | 각각 84 통과 | 실제 AI5 PC 검증과 구별 |
| 별도 프로세스 강제 종료/SQLite 재연결 | 중단 단계 재호출 차단 | 전원 장애/디스크 손상 재현은 아님 |
| 실제 Linux Docker smoke | 통과 | readonly 소스, 인증 미전달, 원본 테스트 약화 감지 |
| 실제 #36 기준 소스의 Node 검사 | candidate 85 + baseline 85 통과 | 원본 소스의 검사이며 AI 생성 코드의 검사 결과가 아님 |
| 기존 REST migration CI | offline-rest/windows-engine 모두 성공 | 해당 기반 코드의 기존 회귀, 실제 브로커 증거 아님 |
| 로컬/원격 코드 트리·공백 검사 | 트리 동일, diff check 통과 | GitHub 게시 코드 기준 |

- [전달함/실제 컨테이너 CI](https://github.com/breadday/CherryPulse-KR-01/actions/runs/46418097199)
- [기존 REST/Windows 엔진 CI](https://github.com/breadday/CherryPulse-KR-01/actions/runs/46418097157)

실제 Docker 검사에서 발견한 Node 출력 형식 차이는 TAP reporter 명시로 수정했다.
실제 프로젝트 회귀에 필요한 공개 종목 디렉터리·wrangler 설정·고정 검사 도우미는
읽기 전용 검사 자료로 포함했다. 원본 테스트를 빼거나 제한을 풀어서 통과시키지 않았다.

## AI5 연결과 다음 작업

- [#34 연결 확인](https://github.com/breadday/CherryPulse-KR-01/issues/34): 보고 작성 시점 회신 없음. PC가 꺼졌다고 단정하지 않는다.
- [#36 일반 개발 요청](https://github.com/breadday/CherryPulse-KR-01/issues/36): 브라우저 로그 UTF-8 크기 제한 수정. 작업 등록 완료, 실제 실행 미확인.
- [#37 최초 교체 지시](https://github.com/breadday/CherryPulse-KR-01/issues/37): 검증된 코드를 별도 설치하고 단발/중복/결과서/PR/watch를 확인한다.

기존 v3는 3개 lab 파일만 수정하며 자가 업데이트 기능이 없다.
따라서 #37 최초 교체는 AI5에서 한 번 수행해야 한다. 이번 GitHub 등록을 실제 설치로 간주하지 않는다.
교체 후에는 이 창에서 #36과 같은 작업을 등록하면 AI5가 작업 내부의 검사·검토·제한된 수정·결과 보고를 진행한다.

남은 검증은 AI5 Docker Linux 환경, 기존 Codex 로그인 조합, 실제 모델 생성/검토 왕복,
완료 마커/journal/ref/PR 중복 방지와 단일 watch다. Python 프로필의 의존성 이미지 실측은 후속이다.
종목헌터 등 비공개 프로젝트, 자동 재시작, 새로운 제품 요구사항의 무한 생성은 이번 범위가 아니다.
main 병합·배포·브로커 API·모의/실계좌 주문·예약 실행은 수행하지 않았다.
