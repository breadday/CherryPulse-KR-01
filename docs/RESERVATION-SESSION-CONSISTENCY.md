# 예약 세션 경합 — 2026-12-01 로컬 후속 후보

## 변경 동작

예약 세션 epoch와 목록 조회 generation을 구분한다. 로그인/조회/저장/모의주문 사전확인·대조가
시작한 세션을 각 await 뒤에 확인한다. 잠금·PIN 변경 전에 시작한 성공·실패 응답은 새 GET/POST,
로그인 상태, 목록, 버튼 및 문구를 복원하지 않는다. 오래된 카드의 수정·취소도 차단한다.
잠금 후 pageshow/자동 갱신/검증되지 않은 device-unlocked 이벤트로 목록을 복원하지 않는다.
명시적으로 다시 인증한 현재 세션의 이벤트만 허용한다. 이벤트 detail의 ticket 형식과 기존 URI/HTTP 계약은 유지한다.

로그아웃은 시작 즉시 로컬 화면을 잠근다. 원격 해제가 실패하면 미확인으로 표시하고 로그인 상태를
복원하지 않는다. 이미 전송한 mutation/주문을 자동 취소·재전송하거나 미전송으로 단정하지 않는다.
성공 로그인 뒤 목록 확인이 성공할 때 PIN을 초기화하는 규칙도 유지한다.

## 쿠키 쓰기 순서와 범위 확대

응답 이후 epoch 검사만으로 Set-Cookie를 차단할 수 없다. 같은 쿠키를 쓰는 예약 로그인,
계좌·전체 PIN 인증, embedded 보드 인증, 로그아웃, PIN 복구를 공유 coordinator로 연결했다.
같은 대시보드의 iframe은 부모 coordinator를 공유한다. 다른 탭은 동일한 Web Lock 이름을 사용한다.
이전 인증 요청의 응답 본문 처리가 끝난 다음에 다음 쿠키 쓰기 요청을 시작한다.
로그아웃은 이전 로그인 뒤에서 반드시 수행하며, 이전 응답의 UI 처리는 무효화한다.
인증 요청을 시간 초과로 끊고 다음 인증을 시작하는 흐름은 제거했다. 응답이 계속 미도착하면
후속 인증은 대기할 수 있다. 이 경우 임의로 잠금을 해제하거나 인증 요청을 재전송하지 않는다.

로그인 시작·잠금·PIN 변경 시 localStorage의 비밀정보 없는 버전 표식을 바꾼다. 저장소 기록 실패나
Web Locks 미지원 브라우저에서는 인증을 전송하지 않는다. PIN/티켓/쿠키는 이 표식에 저장하지 않는다.
이벤트는 coordinator가 실제 발행한 객체와 현재 버전이 일치할 때만 소비한다. iframe의 범위 없는
cp-board-unlocked 문자열만으로 부모 화면을 열지 않는다. 보드 resume도 잠금 뒤에는 거부한다.

이 때문에 #46 최초 allowed_paths 외에 account-device-view.js, account-view.js, pin-settings.js,
board/cloud-client.js 및 board/index.html을 함께 변경했다. 기존 AI5 작업을 재실행한 결과가 아니라
사용자의 계속 개발 지시에 따른 별도 로컬 후보다. 서버 API·DB·주문 계약은 변경하지 않았다.

## 검증과 한계

- 명령: `node --test --test-reporter=tap cloud/worker.test.mjs web/board/*.test.js`
- 실제 결과: 전체 113건 통과. 기존 파일 16개의 86건은 기준/후보 모두 통과하며 원본 파일을 변경하지 않았다.
- 신규: 초안 5건, 세션 22건. 제어 가능한 Promise, VM DOM, 대역 fetch, 쿠키 쓰기 순서 모사,
  Web Lock 대역 및 실제 계좌 PIN/보드/PIN 복구 소스 연결을 사용한다.
- 실제 브라우저 검사: `node tools/verify_reservation_browser.cjs`. localhost HTTPS 대역 서버에만 연결하며
  실제 Secure HttpOnly 쿠키와 Chromium의 Web Locks를 확인하는 6개 시나리오를 준비했다.
  이 환경은 Playwright 브라우저가 없고 시스템 Chromium wrapper의 실행 파일도 없어 시작하지 못했다.
  6건을 통과했다고 보고하지 않는다. 별도 독립 검토도 미수행이다.
- AI5 실행기 결과: 기존 #45·#46은 NEEDS_WORK 그대로다. 새 후보의 AI5 실행 결과는 없다.
- 실제 API/브로커/계좌·주문·예약·운영 DB·배포 검증은 하지 않았다.

근거: `orchestration/reviews/LOCAL-P1-P2-20261201-checks.json`.

## 독립 검토 후속 갱신

최신 결과는 `docs/orchestration/reviews/LOCAL-P1-P2-REVIEW-20261201.md`를 기준으로 한다.
독립 검토에서 다중 탭 Web Lock 순서 및 지연 storage 이벤트 결함을 재현하고 수정했다.
최신 전체 검사 117건, 신규 P1 5건 + P2 26건. 독립 검토자도 관련 31건 통과를 확인했다.
코드 검토 READY / 실제 브라우저 인수 UNCLEAR. 앞선 113건과 독립 검토 미수행은 최초 단계의 기록이다.

## 사용자 결정 — 실제 쿠키 검사 추후 확인

2026-12-01 사용자가 로컬 파일 미수신으로 현재 실행이 불가하다고 알리고, 실제 쿠키 검사를
추후 확인으로 남긴 뒤 다음 단계 진행을 지시했다. BROWSER-01=DEFERRED_BY_USER.
실제 쿠키 인수 미확인은 유지하되 다음 오프라인 개발을 막지 않는다.
후속 P3 별도 로컬 통합 검사7건과 전체124건 통과, P4 선정은 `docs/PRODUCT-INTEGRATION-ACCEPTANCE.md`에 기록했다.
