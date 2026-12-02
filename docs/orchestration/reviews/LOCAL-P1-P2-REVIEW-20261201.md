# P1/P2 독립 검토 및 후속 수정 결과

작성: 2026-12-01 KST. 브랜치 `fix/p1-p2-local-20261201`.
기준 커밋 `eb244a6aa1d5967e7a8eb5b9d2706f0c8f02347d`, 최초 구현 `3e2422f`, 최초 문서 `28bea60`.
이 문서는 최초 113건 검사 기록 이후의 실제 독립 검토·수정·재검증 결과다.

## 독립 검토에서 찾은 결함과 수정

별도 검토 에이전트 independent_review는 구현에 참여하지 않고 diff와 테스트를 검사했다.
초기 판정은 NEEDS_WORK였다. 다음 두 결함을 실제 coordinator VM으로 재현했다.

1. 다중 탭 인증 요청 순서: A의 이전 로그인 중 A의 로그아웃과 B의 새 로그인이 등록되면,
   로컬 serial 큐 때문에 B의 Web Lock 신청이 먼저 들어가 old-cookie → fresh-login-cookie → logout-clear-cookie가 됐다.
   Web Lock 신청을 run 호출 시 즉시 등록하고 로컬 serial은 비브라우저 fallback에만 쓰도록 수정했다.
   검토자는 old-cookie → logout-clear-cookie → fresh-login-cookie로 바뀐 것을 재확인했다.
2. 지연된 storage 이벤트: 현재 저장 버전과 다른 오래된 이벤트가 새 로그인 epoch까지 무효화했다.
   이벤트 버전·현재 저장 버전·마지막 관측 버전을 비교해 오래되거나 중복된 이벤트를 무시한다.
   버전 키 삭제 및 clear 이벤트의 null 값도 initial로 정규화했다.

회귀 4건을 추가했다. 기존 소스/테스트를 숨기거나 AI5 실패 journal을 변경하지 않았다.

## 최종 확인된 결과

| 구분 | 결과 |
|---|---|
| 전체 Node 회귀 | 117/117 통과 |
| 신규 관련 테스트 | P1 5건 + P2 26건 = 31건 |
| 독립 검토자의 직접 재실행 | 관련 31건 통과 |
| 독립 코드 검토 | READY |
| 실제 브라우저 쿠키 인수 | UNCLEAR — 실행하지 못함 |
| git diff --check / 검사 서버 JS 문법 | 통과 |
| AI5 실행 재개 / push / PR / CI / 배포 | 미수행 |

독립 검토자의 최종 회신: 코드 검토 READY, 실제 브라우저 쿠키 인수 UNCLEAR.
별도 검토자가 소스를 수정하거나 push·배포·브로커 호출을 하지 않았음을 확인했다.
전체 117건은 브라우저의 실제 Set-Cookie 검증을 대체하지 않는다.

## 실제 브라우저 검사 시도와 남은 차단

기존 standalone 스크립트는 Chromium 실행 파일 부재로 시작하지 못했다.
이번에는 로컬 대역 서버와 실제 앱/iframe을 사용하는 클릭 실행 검사 화면을
`tools/serve_reservation_browser.cjs`에 추가했다. 6개 시나리오를 준비했으며 통과로 표시하지 않았다.

- 연결된 Chrome에서 localhost:8765 접근: ERR_CONNECTION_REFUSED.
- 별도 격리 cloud 브라우저에서 같은 로컬 서버 접근: ERR_CONNECTION_REFUSED.
- 작업 환경에 Playwright 공식 Chromium 설치 시도: 공식 다운로드 서버 HTTP 403으로 설치 실패.
- 검사 종료 후 임시 로컬 서버를 중지했다. 브라우저 보안 제한 우회나 외부 배포는 하지 않았다.

Preview 차단은 push/PR 보류 사유이며, 브라우저 검사 자체의 전제 조건이 아니다.
현재 브라우저가 없는 개발 환경과 로컬 서버에 접근하지 못하는 연결 브라우저가 실제 차단 사유다.
실행 가능한 브라우저가 있는 동일 환경에서 다음 중 하나를 실행해야 실제 쿠키 결과를 얻는다.

```sh
node tools/verify_reservation_browser.cjs
# 또는 로컬 검사 화면:
node tools/serve_reservation_browser.cjs
# 같은 컴퓨터 Chrome에서 http://localhost:8765/__test 를 열고 '검사 시작' 선택
```

대역 서버만 사용한다. 실제 계좌·키움 API·운영 DB·주문·예약 실행을 하지 않는다.
실제 브라우저 결과가 확보될 때까지 전체 인수 완료로 승격하지 않는다.

## 자동 개발 상태

이번 턴에서는 독립 검토 → 결함 수정 → 회귀 추가 → 전체 재검사 → 별도 재검토를 실제 수행했다.
그러나 AI5 무인 실행기를 재개한 상태는 아니다. 현 실행기는 READY/UNCLEAR에서 자동 게시하며
Preview 차단이 보장되지 않았으므로 새 실행 작업 등록과 원격 게시를 보류했다.
브라우저 미확인과 게시 차단을 풀기 전까지 P3 완료 및 다음 기능 완료를 주장하지 않는다.

## 사용자 결정 — 실제 쿠키 검사 추후 확인

2026-12-01 사용자가 로컬 파일 미수신으로 현재 실행이 불가하다고 알리고, 실제 쿠키 검사를
추후 확인으로 남긴 뒤 다음 단계 진행을 지시했다. BROWSER-01=DEFERRED_BY_USER.
실제 쿠키 인수 미확인은 유지하되 다음 오프라인 개발을 막지 않는다.
후속 P3 별도 로컬 통합 검사7건과 전체124건 통과, P4 선정은 `docs/PRODUCT-INTEGRATION-ACCEPTANCE.md`에 기록했다.
