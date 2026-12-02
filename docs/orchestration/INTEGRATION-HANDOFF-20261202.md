# P1~P6 통합 및 쿠키 검사 인계 — 2026-12-02

## 기준과 완료 범위

원격 P1~P4 전달 브랜치 feat/reservation-retrieval-status-20261201의 17a5eac601399df751504793debc2ed1e30a220a에서 별도 integration/board-cookie-verified-20261202 브랜치를 구성했다. 추가된 P6 작업 지시 문서를 보존했다. 사용자 첨부 #48/#50 후보 인수, 매수 카드 버전 표시 보완, 선택한 버전 토글 회귀, 로컬 검사 서버 정적 파일 오류 수정을 포함한다.

직접 전체 검사: node --test --test-reporter=tap cloud/worker.test.mjs web/board/*.test.js tools/serve_reservation_browser.test.cjs — 164/164 통과. 이는 앱 검사 163건과 검사 서버 HTTP 회귀 1건이다.

사용자가 localhost:8765의 실제 Chrome 실행 결과 PASSED 6/6을 전달했다. Secure HttpOnly 쿠키와 Web Locks=true, brokerCalls=false. 원문은 docs/COOKIE-BROWSER-RESULT-20261202.md. 두 독립 iframe 문서 검사는 실제 별도 탭 검사와 구분한다. 과거 NEEDS_WORK/UNCLEAR 종료 이력은 변경하지 않는다. 별도 SHA-256 보고서와 실행기 ready.json을 이번 인계 필수 조건으로 요구하지 않는다.

## AI5 적용 순서

기존 변경과 보존 후보를 먼저 유지하고 별도 checkout/worktree에서 아래 브랜치를 확인한다. 기존 폴더를 reset/강제 덮어쓰지 않는다.

```powershell
git fetch origin integration/board-cookie-verified-20261202
git worktree add ..\CherryPulse-integration-review origin/integration/board-cookie-verified-20261202
cd ..\CherryPulse-integration-review
node --test cloud/worker.test.mjs web/board/*.test.js tools/serve_reservation_browser.test.cjs
node .\tools\serve_reservation_browser.cjs
```

Chrome에서 http://localhost:8765/__test 를 열면 저장소에 포함된 최신 소스로 쿠키 검사를 실행할 수 있다. 실제 PIN 입력 불필요. 기존 별도 ZIP의 검사 결과와 저장소 checkout 결과를 구분한다.

## 다음 실제 화면 확인

별도 검토 환경에서 이름으로 종목 검색·추가 → 매수/손절 패턴 연결 → 같은 이름·조건의 v1/v2 구별·개별 활성 전환 → 새로고침 후 유지 → 예약 조회 상태 표시를 확인한다. 서버 없이 여는 정적 8080 화면은 운영 인증/API 확인을 대신하지 않는다.

## 게시와 미결

최신 사용자의 진행 지시에 따라 별도 통합 브랜치와 Draft PR 게시를 진행한다. 기존 Vercel Git 연동 자동 Preview 발생 가능성이 있다. 이 문서 작성 시 게시 SHA/PR/원격 CI는 아직 확인 전이며 실제 응답으로 후속 결과를 보고한다. main/운영 브랜치 병합·수동 배포·AI5 적용 완료·운영 로그인 성공은 주장하지 않는다. 감시기 재시작과 신규 자동 개발 작업 등록은 하지 않는다.
