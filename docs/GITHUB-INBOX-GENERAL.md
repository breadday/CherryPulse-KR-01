# AI5 일반 개발·결과 보고·후속 검토

2026-11-30. 기존 v3 설치 기준 `675b57d`, 후속 브랜치
`feat/orchestration-general-development-20261130`.

## 목적과 현재 상태

ChatGPT에서 소스/이전 결과를 확인하고 GitHub에 일반 자연어 지시를 등록하면,
AI5가 구현 → 오프라인 검사 → 별도 정적 검토 → 필요 시 수정 → 결과서/Draft PR을 남긴다.
사용자가 매 작업마다 지시를 AI5로 옮기는 단계를 없앤다. 이 창이 닫혀도 AI5의 수신기는
등록된 작업 내부의 검사·검토·한 차례 수정을 진행한다. 다음 제품 요구사항의 발굴과
새 ChatGPT 대화 시작은 사용자가 맡는다.

**AI5 v4 연결 검증 완료.** #37 설치 회신에는 설치 SHA `7d9172d0fb5f6eca041a29eba9ac1cebd203cb86`,
현장 표준 unittest 84건 통과, 기존 ChatGPT 로그인과 Docker Linux 확인, 기존 journal 재사용과
v4 watch 한 개가 기록되어 있다. 이전 v3 감시기의 종료 시점과 원인은 미확인이다.
이 문서의 현장 상태는 해당 회신을 기준으로 한다. [#37 설치 결과](https://github.com/breadday/CherryPulse-KR-01/issues/37#issuecomment-7278844722)

- #34 연결 확인은 단발 실행 뒤 응답 한 건이 기록됐다. [#34 연결 확인](https://github.com/breadday/CherryPulse-KR-01/issues/34)
- #36은 생성 코드의 고정 Node 검사에서 후보 86건과 기준 커밋 원본 테스트 85건 통과, 독립 정적 검토 `READY`, 수정 0회를 기록했다. 커밋 `eb244a6aa1d5967e7a8eb5b9d2706f0c8f02347d`와 결과서를 포함한 Draft PR #38이 생성됐다. 재실행 후 모델 호출·검사·커밋·PR은 추가되지 않았다. 설치 전 코드 검증의 Node 결과는 후보 85건과 원본 85건이었다. [#36 일반 개발 요청](https://github.com/breadday/CherryPulse-KR-01/issues/36) · [Draft PR #38](https://github.com/breadday/CherryPulse-KR-01/pull/38)
- PR #38의 CI `46421199736`에서 `windows-engine`, `reservation-dry-run`, `offline-rest`가 모두 `success`로 기록됐다. ChatGPT 정적 검토 의견에는 차단 문제 없음과 실제 Chrome 재검증 미수행이 기록됐다. [CI 실행](https://github.com/breadday/CherryPulse-KR-01/actions/runs/46421199736) · [정적 검토 의견](https://github.com/breadday/CherryPulse-KR-01/pull/38#issuecomment-7278905522)
- 실행기의 직접 배포 명령은 없었다. PR 게시로 기존 Vercel Git 통합의 Preview가 자동 배포됐고 `Ready`가 확인됐다. 운영 브랜치 병합과 운영 배포는 없었다. [#37 배포 확인](https://github.com/breadday/CherryPulse-KR-01/issues/37#issuecomment-7278849134)

자동 시작·재시작, 서비스·예약 시작, Python 검사 이미지는 미설정이다. 종목헌터·키움트레이더 등 비공개 프로젝트는 미연결 상태다. 실제 브라우저 및 계좌 검증은 수행하지 않았다.

## 작업 계약

공개 `breadday/CherryPulse-KR-01`의 breadday가 작성한 열린 Issue만 처리한다.
제목은 `[hermes-task]`로 시작하고 본문 전체는 다음 JSON이다.

```json
{
  "version": 4,
  "target": "AI5",
  "action": "develop",
  "project": "cherryplus",
  "base_branch": "검토한 실제 기존 브랜치",
  "expected_head": "정확한 40자리 커밋",
  "instruction": "한국어 일반 작업 지시. 요구 동작과 완료 기준을 구체적으로 쓴다.",
  "allowed_paths": ["web/board/log-view.js", "web/board/log-view.test.js"],
  "context_paths": ["web/board/log-view.js", "web/board/log-view.test.js"],
  "checks": ["node"]
}
```

지시서 원문은 instruction에 담고 참고할 공개 문서는 context_paths에 넣는다.
모델은 제공된 소스와 검토 내용을 바탕으로 작업한다. 기준 커밋의 공개 종목 디렉터리 `web/data/symbols.json`과 `wrangler.jsonc` 등 고정된 검사 자료는 읽기 전용으로 포함하며 수정 대상으로 받지 않는다.
수정은 지정된 최대 20개 파일, 문맥은 최대 40개/240KB다. 전체 파일 내용으로 수정·추가하며
삭제/이동/바이너리는 지원하지 않는다. 일반 JS/Python 문법에 v3의 AST 제한을 적용하지 않는다.
web/cloud/execution/contracts/tests/docs의 텍스트 코드를 다룬다. Windows 예약 파일명,
경로 탈출·대소문자 충돌·symlink·인증/운영 자료·과거 back·수신기 자체·워크플로·의존성 잠금·
AGENTS.md·결과서 덮어쓰기는 거부한다. 비공개 종목헌터/키움트레이더는 이 작업함에 넣지 않는다.
범위 밖 지시는 별도 검토/프로필 확장이 필요하다.

## 실행·후속 검토

1. 새 no-checkout clone의 HEAD를 expected_head와 대조한다. 원래 작업 clone은 바꾸지 않는다.
2. 파일 스냅샷과 operator가 준비한 검사 이미지의 실제 존재를 확인한다.
3. 기존 ChatGPT 로그인 native Codex에 자료만 전달해 변경 JSON을 받는다. 도구/셸/플러그인과 API 키를 끈다.
4. 생성 코드를 호스트에서 실행하지 않는다. Docker Linux container에 소스만 읽기 전용으로 전달한다.
5. 변경된 테스트를 포함한 후보 검사와 **기준 커밋의 원본 테스트를 복원한 별도 검사**를 모두 실행한다.
6. 통과하면 새 Codex 호출로 원본·변경·실제 검사 근거를 독립 정적 검토한다. 실행하지 않은 실기기/계좌 검증은 주장하지 않는다.
7. NEEDS_WORK 또는 테스트 실패면 검사 수치/검토 의견을 입력으로 한 차례 수정한다. 최대 구현 2회·검토 2회다.
   모델/런타임/인증/컨테이너 오류는 수정 재시도 대상이 아니다. 테스트 원문은 로컬에 남긴다. 실패 수정 시에는 격리 컨테이너 로그의 검사별 마지막 6KB를 민감 문자열 마스킹 후 모델에 자료로 전달하며 공개 보고에 넣지 않는다.
8. READY이면 결과 문서와 코드의 Draft PR을 만든다. UNCLEAR도 검증된 코드의 Draft를 남기되 해당 판정과 미확인을 명시한다.
   두 번째 NEEDS_WORK/검사 실패는 PR을 만들지 않고 결과를 보고한다. 실패 코드와 자료는 보존한다.

별도 정적 검토는 구현자의 자기 보고와 분리한 호출이다. 다른 모델/사람의 승인과 실제 브라우저 검증에는 별도 근거가 필요하다.
실행기는 main 병합·직접 배포·모의/실계좌 API 호출·주문·예약 실행을 하지 않는다.
PR 게시는 기존 Git 통합의 Preview 자동 배포를 유발할 수 있다. 결과에는 실행기의 직접 배포, Preview 자동 배포, 운영 배포를 각각 기록한다.

## 검사 환경

로컬 operator 정책 파일은 checkout 밖에 둔다. Issue는 명령·실행 파일·이미지를 지정할 수 없다.

```json
{
  "docker": "현장에서 확인한 docker 실행 파일 절대 경로",
  "images": {
    "node": "sha256:현장에서 확인한 로컬 Linux 이미지 ID 64자리"
  }
}
```

검사 시 pull/install을 하지 않는다. Node는 준비 단계에서 `node:24-bookworm-slim`을 가져와
실제 image ID로 고정할 수 있다. AI5에 Docker가 없거나 Linux container가 준비되지 않았으면
설치/관리자 권한/재부팅을 임의 수행하지 말고 `CHECK_IMAGE_UNAVAILABLE` 등 한계로 보고한다.

- `node`는 web/cloud의 `.test.js`와 `.test.mjs`를 argv 목록으로 `node --test` 실행한다.
- `python`은 필요한 의존성이 이미 설치된 별도 Python 3.15 이미지로 `python -B -m pytest -q -p no:cacheprovider tests/execution`을 실행한다.

AI5 첫 연결에서는 Node를 검증했다. Python 검사 이미지 준비와 이 이미지를 사용한 프로젝트 회귀 검사는 후속이다.
실행 파일은 고정 정책에서만, 테스트 선택은 고정 코드에서만 정한다. npm scripts/pip/install/shell은 실행하지 않는다.

container는 network none, 읽기 전용 root/source, 비특권 uid, capability 제거,
CPU 2/메모리 1GB/PID 128 제한, /tmp 128MB만 쓰기 가능하다.
호스트 인증·state-dir·원본 개발 clone·Docker socket은 mount하지 않는다.
명령당 300초/출력 2MB 한도다. timeout/출력 초과 후 해당 이름의 container를 제거한다.
격리는 호스트 보호에 쓰인다. 표시 테스트 수는 실제 프로세스 출력 파싱값이며 코드의 의미는 별도 검토에서 확인한다.

## 결과·복구 계약

SQLite `profiles/cherryplus-general/general.sqlite3`에 지시 해시와 단계별 선점/결과를 FULL synchronous로 기록한다.
동일 Issue 본문을 바꿔 재실행하지 않는다. 중단된 생성/검토 단계는 재호출하지 않고 INTERRUPTED_NO_RETRY로 보고한다.
완료된 단계는 재사용한다. 모델/검사 완료 후 게시 오류는 immutable ready에서 Git 객체/브랜치/기존 PR을 대조해 게시만 재개한다.
작업/검사 파일과 응답은 checkout 밖 기존 private state-dir의 별도 프로필에 보존한다.
저장된 완료 결과의 댓글 전송 실패는 결과를 재사용한다. GitHub에 반영됐으나 응답·조회가 지연되는 경우에는 댓글이 중복될 수 있다.

공개 Issue 결과에는 코드·검사 종류/종료 코드/수치·review·PR/commit을 기록한다.
PR에는 `docs/orchestration/results/issue-N.md`를 실행기가 추가한다. 기준 SHA, 변경 파일,
검사 이미지/종료 코드/수치, 정적 검토 판정, 수정 횟수, 패치 해시, 미실행 범위를 적는다.
원문 테스트 로그·인증·호스트 경로는 올리지 않는다. 상세 파일은 기존 private state-dir에서 보존한다.
CI/미리보기 결과는 실제 GitHub check를 별도 확인한다. 자동 병합은 하지 않는다.

## 새 환경의 최초 설치 참고 절차

현재 AI5는 위 회신에 기록된 기존 v4 설치를 사용한다. 아래 단계와 명령은 별도 환경에서 처음 설치할 때 참고한다.
설치 Issue의 정확한 SHA를 사용하고 원본 소스/미커밋 변경/기존 실패 journal을 보존한다.

1. BREADDAY_AI5/gh breadday, 기존 native Codex·state-dir·감시기 명령을 로컬에서 확인한다. 값은 공개하지 않는다.
2. 새 별도 clone에 지정 브랜치/SHA를 준비한다. 기존 clone을 pull/reset/stash/checkout하지 않는다.
3. 이 문서/AGENTS.md/새 소스를 읽고 전용 표준 unittest 전체와 runtime --check-runtime을 확인한다.
4. Docker Linux 엔진/로컬 Node 이미지와 정책 JSON을 준비한다. 새 키/과금 API를 설정하지 않는다.
   Python 프로필은 검증된 이미지가 있을 때만 등록한다.
5. 교체할 감시기 한 개를 정상 종료하고 같은 OS lock/state-dir로 새 실행기 dry-run을 한다.
6. 지정 v4 시험 작업을 단발 실행한다. Node 실제 검사·별도 검토·결과서·Draft PR과 중복 방지를 검증한다.
7. 성공이면 아래 watch 한 개를 실행한다. 실패이면 기존 v3 감시기를 복구하고 실패 자료를 보존한다.
8. 설치 Issue에 SHA/검사 수/이미지 준비/단발 결과/PR·결과서/중복 방지/watch 개수/미확인을 기록한다.

```powershell
python -B -m unittest discover -s tools/github_inbox -p 'test_*.py' -v
# 아래 변수는 설치 대상 환경에서 확인한 값이다.
$worker = @('-B', 'tools/github_inbox/general.py', '--project', $newClone,
  '--state-dir', $existingPrivateState, '--codex', $existingNativeCodex, '--policy', $localPolicy)
python @worker --dry-run
python @worker --enable-general
python @worker --enable-general
# 단발/중복 검증 성공 후
python @worker --enable-general --watch
```

v1/v2/v3도 새 프로세스가 함께 수신한다. 기존 state-dir을 재사용해 이전 완료 작업을 재실행하지 않는다.
로그아웃·절전·종료 시 멈춘다.
