# AI5 진행 상태와 시간별 확인

2026-11-30. 구현 준비, 실제 AI5 적용은 업그레이드 Issue의 현장 결과로 확인한다.
기존 #37의 v4 설치를 다시 수행하거나 완료 journal을 초기화하지 않는다.

## 확인 위치와 주기

- [#41 AI5 상태 게시물](https://github.com/breadday/CherryPulse-KR-01/issues/41): 5분마다, 단계 변경 시 본문 갱신.
- ChatGPT의 'AI5 개발 진행 점검': 사용자 요청에 따라 1시간마다 GitHub 상태/결과/CI 확인 후 보고.
- 이 스케줄은 AI5의 Windows 작업 스케줄러/서비스/자동 시작을 설정하는 기능과 별개다.
- 생존 신호 적용 전 #41의 초기 안내 본문은 실행 중이라는 증거가 아니다.

## 상태 계약

상태 JSON의 고정 필드는 schema_version, target, heartbeat_at, stage, phase_changed_at,
active_issue, last_completed_issue, last_code, last_poll_at, last_poll_ok_at,
heartbeat_interval_seconds, stale_after_seconds, phase_budget_seconds다.
시각은 timezone이 있는 ISO 8601 UTC이며 사용자 보고 시 Asia/Seoul로 변환한다.
호스트 경로/PID/계좌/인증/원문 로그/모델 응답은 포함하지 않는다.

| 근거 | 판정 |
|---|---|
| 신선한 WAITING, active_issue 없음 | 작업 대기: 진행 중인 작업이 없음 |
| 신선한 active_issue와 SOURCE/GENERATE/TESTS/REVIEW 등 | 진행 중 |
| last_code=PR_CREATED | 해당 마지막 작업 완료, 현재 대기와 구분 |
| FAILED 또는 POLL_ERROR | 실패 또는 통신 오류, 마지막 코드/확인 시각 표시 |
| PUBLISH_PENDING | 검증된 결과 게시 대기, 모델 재호출 없음 |
| 실제 heartbeat_at이 15분 초과 지연 | 중단 의심: 종료/절전/네트워크 원인은 미확정 |
| 신호는 신선하나 단계 예산+120초 초과 | 단계 지연/중단 의심: 생존 스레드와 작업 진행을 구분 |
| STOPPED | 정상 종료 기록; 강제 종료 때 이 기록이 없을 수 있음 |
| 신호 미설치/읽기 실패/잘못된 시각·형식 | 확인 불가 |

단계 예산(초)은 SOURCE 600, CHECK_ENVIRONMENT 120, GENERATE 900, TESTS 1320,
REVIEW 900, READY 30, PUBLISH 900이다. 그 밖의 대기/실패/종료 단계에는 임의의 작업 예산을 적용하지 않는다.
5분 신호/15분 기준과 별개로 사용자 보고 스케줄은 1시간마다다.
따라서 중단 의심 기준 도달 후 다음 시간별 점검까지 지연될 수 있으며 실시간 알림으로 표현하지 않는다.

## 동작과 한계

progress.py의 별도 스레드는 자료 게시만 한다. 모델 호출/작업 선점/SQLite 단계 결과 변경/재시작을 하지 않는다.
GitHub 전송 실패는 개발 재실행을 유발하지 않는다. 상태 Issue는 고정 공개 저장소의 breadday가 작성한
열린 '[AI5 상태]' Issue만 허용한다. 동일 본문을 PATCH하며 반복 댓글이나 코드 push를 만들지 않는다.
로컬 마지막 snapshot은 기존 private state-dir의 profiles/cherryplus-general/heartbeat.json에 원자적으로 저장한다.
상태 본문 변경 자체는 앱 코드 PR 게시가 아니며, 기존 PR의 Vercel Preview 자동 배포 설정을 바꾸지 않는다.

상세 작업 단계는 v4 일반 개발만 계측한다. v1~v3 내부 모델/개발 단계는 계측하지 않는다.
그 경로가 실행 중이면 상태 본문만으로 v4 작업이 실행 중이라고 추정하지 않는다.
일반 작업의 실패는 다음 유효 작업이 시작할 때까지 표시하고, 완료 후 WAITING에는 마지막 완료 Issue와 코드를 남긴다.
이 신호는 프로세스가 자료를 게시할 수 있다는 근거이며 사업 기능의 정확성이나 계속된 작업 진척 보장은 아니다.

## AI5 기능 업그레이드

현재 7d9172d 설치는 동작 중인 기준이다. 이 기능은 새 runtime 코드이므로 현장에서 검증된 새 버전으로
한 번 교체해야 한다. 기존 v4의 일반 개발 허용 경로에 수신기 자체가 없으므로 일반 작업 Issue로 자가 업데이트하지 않는다.
이 파일을 읽었다는 이유만으로 #37 재설치나 현재 감시기를 중단하지 않는다.

업그레이드 Issue의 정확한 commit을 **새 별도 clone**에 준비한다. 기존 journal/state-dir/Codex/policy와
원래 개발 clone을 보존한다. 표준 unittest 전체, 기존 runtime 사전 점검과 Docker 검사를 통과한 후,
기존 감시기 한 개만 정상 종료하고 같은 인수에 '--status-issue 41'을 추가해 새 general.py를 실행한다.
처음에는 단발으로 #41의 실제 JSON, 종료 후 STOPPED, 기존 완료 작업/모델/PR 증가 없음을 확인한다.
성공 후 watch 한 개로 시작하고 GitHub 본문이 갱신되는 것을 확인한다. 실패면 이전 v4 한 개를 복구한다.
기존 #36/#39를 새 Issue로 복제하거나 본문을 바꿔 재실행하지 않는다. 새 인증·운영 DB·주문·예약·배포·서비스 변경은 없다.

--dry-run은 '--status-issue 41'이 있어도 상태 API 쓰기를 하지 않는다.
상태 옵션을 생략하면 이전처럼 상태 게시 없이 동작한다. 단발 실행이 끝나면 STOPPED가 정상이다.

## 검증

로컬 Python 3.12 표준 unittest 97건 통과(기존 84+신규 13).
신선/경계/오래된 신호, 단계 지연, 실패 유지/복구, 게시 대기, 허용 Issue,
고정 PATCH/원자적 저장, 미설정 무호출, 전송 timeout 뒤 스레드 생존/종료,
관측 오류와 영속 작업 선점의 분리를 검사했다. GitHub 게시와 실제 AI5 프로세스는 대역이다.
CI와 실제 #41 현장 갱신은 각각 별도 확인한다. 자동 복구/재시작을 구현했다고 주장하지 않는다.
