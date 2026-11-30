# 일반 개발 오케스트레이션 확장 결과

2026-11-30 (한국) · **AI5 v4 연결 검증 완료**

## 보존한 변경

- 구현 Draft PR [#35](https://github.com/breadday/CherryPulse-KR-01/pull/35).
- 검증·설치 코드 SHA `7d9172d0fb5f6eca041a29eba9ac1cebd203cb86`.
- 기반 AI5 설치 코드 `675b57df47ba54e409e050ec890717e6df3d1e69`.
- 일반 실행기 `tools/github_inbox/general.py`.
- 작업 계약·복구·새 환경의 최초 설치 참고 절차 [GITHUB-INBOX-GENERAL.md](../GITHUB-INBOX-GENERAL.md).

v4 작업은 소유자의 일반 한국어 지시와 수정/참조 파일, 기준 branch/SHA, 고정 검사 ID를 받는다.
구현 JSON → 격리 검사 → 별도 정적 검토 → 필요 시 한 차례 수정 → 결과 문서/Draft PR을 연결했다.
총 구현은 최대 2회, 검토는 최대 2회다. 실패/불확실성을 성공으로 승격하지 않는다.
직접 셸 명령·새 의존성·수신기 자체/워크플로/인증/운영 자료 수정은 이 프로필에서 처리하지 않는다.

단계별 SQLite 선점과 결과를 보존하며 중단된 모델 단계는 재호출하지 않는다.
게시 오류는 저장된 ready로 같은 Git 객체/branch/PR을 대조해 재개한다.
댓글 서버 반영 후 응답/조회가 지연되면 댓글이 중복될 수 있다.

## 설치 전 코드 검증 기록

| 검사 | 기록된 결과 | 검증 범위 |
|---|---|---|
| 로컬 Python 3.12 표준 unittest | 84 통과 | 기존 56 + 신규 28, AI/GitHub/Docker 대역 |
| Windows/Ubuntu 전달함 CI | 각각 84 통과 | CI 환경 |
| 별도 프로세스 강제 종료/SQLite 재연결 | 중단 단계 재호출 차단 | 프로세스 종료와 DB 재연결 |
| 실제 Linux Docker smoke | 통과 | 읽기 전용 소스, 인증 미전달, 원본 테스트 약화 감지 |
| #36 기준 소스의 고정 Node 검사 | 후보 85 + 원본 85 통과 | 설치 전 기준 소스 |
| 기존 REST migration CI | offline-rest/windows-engine 모두 성공 | 기반 코드의 기존 오프라인 회귀 |
| 로컬/원격 코드 트리·공백 검사 | 트리 동일, diff check 통과 | GitHub 게시 코드 |

- [전달함/실제 컨테이너 CI](https://github.com/breadday/CherryPulse-KR-01/actions/runs/46418097199)
- [기존 REST/Windows 엔진 CI](https://github.com/breadday/CherryPulse-KR-01/actions/runs/46418097157)

실제 Docker 검사에서 발견한 Node 출력 형식 차이는 TAP reporter 명시로 수정했다.
실제 프로젝트 회귀에 필요한 공개 종목 디렉터리·wrangler 설정·고정 검사 도우미는
읽기 전용 검사 자료로 포함했다. 원본 테스트와 검사 제한을 유지했다.

## AI5 설치와 현장 검증 기록

- #37 설치 회신에 설치 SHA `7d9172d0fb5f6eca041a29eba9ac1cebd203cb86`, 현장 표준 unittest 84건 통과, 기존 ChatGPT 로그인과 Docker Linux 확인, 기존 journal 재사용, v4 watch 한 개가 기록됐다. 이전 v3 감시기의 종료 시점과 원인은 미확인이다. 현재 AI5는 이 회신에 기록된 기존 v4 설치를 사용한다. [#37 설치 결과](https://github.com/breadday/CherryPulse-KR-01/issues/37#issuecomment-7278844722)
- #34 연결 확인은 단발 실행 후 응답 한 건이 기록됐다. [#34 연결 확인](https://github.com/breadday/CherryPulse-KR-01/issues/34)
- #36 브라우저 로그 UTF-8 크기 제한 수정은 생성 코드의 고정 Node 검사에서 후보 86건과 기준 커밋 원본 테스트 85건 통과, 독립 정적 검토 `READY`, 수정 0회를 기록했다. 커밋 `eb244a6aa1d5967e7a8eb5b9d2706f0c8f02347d`와 결과서를 포함한 Draft PR #38을 생성했다. 같은 작업을 재실행한 뒤 모델 호출·검사·커밋·PR은 추가되지 않았다. [#36 일반 개발 요청](https://github.com/breadday/CherryPulse-KR-01/issues/36) · [Draft PR #38](https://github.com/breadday/CherryPulse-KR-01/pull/38)
- PR #38 CI 실행 `46421199736`의 `windows-engine`, `reservation-dry-run`, `offline-rest`가 모두 `success`로 기록됐다. ChatGPT 정적 검토 의견에는 차단 문제 없음과 실제 Chrome 재검증 미수행이 기록됐다. [CI 실행](https://github.com/breadday/CherryPulse-KR-01/actions/runs/46421199736) · [정적 검토 의견](https://github.com/breadday/CherryPulse-KR-01/pull/38#issuecomment-7278905522)

## 배포 기록과 남은 범위

- 실행기의 직접 배포 명령은 없었다. Draft PR 게시로 기존 Vercel Git 통합의 Preview가 자동 배포됐고 `Ready`가 확인됐다. 운영 브랜치 병합과 운영 배포는 없었다. [#37 배포 확인](https://github.com/breadday/CherryPulse-KR-01/issues/37#issuecomment-7278849134)
- 자동 시작·재시작, 서비스·예약 시작, Python 검사 이미지는 미설정이다. 종목헌터·키움트레이더 등 비공개 프로젝트는 미연결 상태다.
- 실제 브라우저 및 계좌 검증, 브로커 API 호출, 모의/실계좌 주문·예약 실행은 수행하지 않았다.

이 갱신의 현장 근거는 위 GitHub 기록이다. 실행기는 이번 문서 변경에 고정 Node 후보 검사와 원본 테스트 검사를 적용하고, 독립 정적 검토를 거쳐 결과·복구 계약에 따라 별도 결과서와 Draft PR을 제출한다.
