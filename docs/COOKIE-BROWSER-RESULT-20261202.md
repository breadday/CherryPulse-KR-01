# CherryPulse 로컬 쿠키 검사 결과 — 2026-12-02

사용자가 수정된 검사 도구 실행 후 전달한 JSON 결과를 기록한다. ChatGPT가 브라우저에서 직접 재실행한 결과는 아니다.

- 결과: PASSED, 6/6 통과
- Secure HttpOnly 쿠키: true
- Web Locks: true
- 테스트 origin: http://localhost:8765
- 증권사 호출: false

검사 항목:

1. 늦은 로그인 이후 로그아웃: 쿠키 삭제와 화면 잠금
2. 늦은 로그인 이후 새 로그인: 최신 쿠키 유지
3. 오래된 device-unlocked와 pageshow는 잠금 해제 불가
4. 계좌 PIN 응답과 로그아웃: 공유 쿠키 순서
5. 보드 iframe 인증은 부모와 동일한 쿠키 큐 사용
6. 별도 문서의 Web Lock: 이전 로그인·로그아웃·새 로그인 순서

## 판정 범위

BROWSER-01의 로컬 클릭 실행 경로는 사용자 제공 근거로 통과했다. 늦은 인증 응답·로그아웃·새 로그인, 오래된 이벤트, 부모와 보드 iframe의 쿠키 쓰기 순서 및 독립 문서 간 Web Locks를 확인했다. 마지막 항목은 검사 도구가 만든 두 iframe 문서이며 실제 별도 탭 테스트와 구분한다.

이는 로컬 대역 서버의 실제 브라우저 쿠키 검사 결과다. 운영 인증 서버·배포 앱·실계좌 인수나 신규 독립 검토 통과로 확대하지 않는다. 기존 과거 보류 이력은 보존한다. 이번 기록으로 GitHub 게시·CI·AI5 프로젝트 반영·배포가 완료되는 것은 아니다.

## 사용자 제공 원문

```json
{
  "status": "PASSED",
  "passed": 6,
  "checks": [
    "늦은 로그인 이후 로그아웃: 쿠키 삭제와 화면 잠금",
    "늦은 로그인 이후 새 로그인: 최신 쿠키 유지",
    "오래된 device-unlocked와 pageshow는 잠금 해제 불가",
    "계좌 PIN 응답과 로그아웃: 공유 쿠키 순서",
    "보드 iframe 인증은 부모와 동일한 쿠키 큐 사용",
    "별도 문서의 Web Lock: 이전 로그인·로그아웃·새 로그인 순서"
  ],
  "actualSecureHttpOnlyCookie": true,
  "webLocks": true,
  "origin": "http://localhost:8765",
  "brokerCalls": false
}
```
