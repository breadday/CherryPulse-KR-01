# AI5 후보 복원 결과

두 작업 모두 `NEEDS_WORK`다. 아래 SHA는 보존된 파일로 만든 로컬 복원 커밋이다. 실패 당시 실행기가 게시한 SHA는 없다.

| 이슈 및 검사 근거 | 로컬 검토 브랜치 | 복원 SHA | 후보 / 원본 비교 통과 | 새 테스트 |
| --- | --- | --- | --- | --- |
| [#45 댓글](https://github.com/breadday/CherryPulse-KR-01/issues/45#issuecomment-7292203810) | `review/ai5-needs-work-45` | `8782f3d6b006c8dacf7cbf28e54ec20de65d97c0` | 91 / 91 | 5 |
| [#46 댓글](https://github.com/breadday/CherryPulse-KR-01/issues/46#issuecomment-7292204390) | `review/ai5-needs-work-46` | `bf0c34f97b902a927ad26741712c63e0a49341f4` | 101 / 101 | 15 |

각 비교 실행의 종료 코드는 0이다. 원본 비교 실행에도 후보가 추가한 테스트가 포함됐다. #45는 당시 로그가 덮어써져 격리 재검사로 확인했다. PIN 확인 입력의 숫자 키패드 속성과 현금 직접 입력 안내가 빠져 있다. #46은 보존된 TAP에서 새 테스트를 확인했다. 지연된 인증 쿠키 응답과 기기 잠금 해제 이벤트의 경합이 남았다.

GitHub 저장소 ID 1197357777로 Vercel 팀을 조회한 결과 연결 프로젝트는 `cherryplus-ui-preview` 한 개였다. 두 복원 커밋의 `web/vercel.json`은 `codex/reservation-auto-reconcile`만 배포에서 제외한다. 두 검토 브랜치의 Preview 차단을 확인할 수 없어 푸시를 보류했다. 이번 작업으로 생성된 원격 브랜치 링크와 배포는 없다.

## 2026-12-01 후속 작업

#47의 게시 보류 패치를 별도 복제본에 적용했다. unittest 114건이 통과했고, 기존 감시기를 정상 종료한 뒤 같은 상태 저장소로 감시기 1개를 재개했다. 전환 전후 작업 4건·단계 기록 31건·최종 결과 4건은 내용 해시까지 일치했다. [#47 현장 적용 기록](https://github.com/breadday/CherryPulse-KR-01/issues/47#issuecomment-7304397446)

#48 매수 미리보기 후보는 AI5가 `LOCAL_READY`로 보존했다. 패치 SHA-256은 `a040cbee5b167c5f8657e3582483e55bd9568fae0a43df61ff1dcd14418d0ec8`이다. 당시 실행기가 보고한 Node 검사는 후보·원본 각각 97건 통과였고, 독립 검토 판정은 `UNCLEAR`였다. [#48 실행기 기록](https://github.com/breadday/CherryPulse-KR-01/issues/48#issuecomment-7304670859)

후속 로컬 재검사에서 보존 패치의 해시를 대조했다. 기준 커밋 `eb244a6aa1d5967e7a8eb5b9d2706f0c8f02347d`의 전체 소스를 임시 디렉터리에 복원해 `web/board/*.test.js`를 실행했다. 원본 76/76건, 후보 87/87건 통과, 양쪽 Node 종료 코드 0이었다. 신규 테스트 파일만 실행했을 때도 11/11건이 통과했다. 앞선 종목 목록 검사 실패는 경로에 포함된 `#`가 파일 URL의 프래그먼트로 해석돼 발생했다. 원본에서도 재현했고 `#` 없는 경로에서 통과했다.

같은 날 19:47 KST에 #41의 생존 신호와 `WAITING`, 활성 작업 없음을 확인했다. 브랜치·PR 게시와 배포는 보류 상태였다. [#41 실행기 상태](https://github.com/breadday/CherryPulse-KR-01/issues/41)

## 검토 브랜치 게시와 모바일 확인

2026-12-01 사용자가 두 검토 브랜치와 결과 문서의 GitHub 게시 및 이에 따른 Vercel Preview 생성을 승인했다. 휴대폰에서 아래 GitHub 링크로 코드와 기록을 확인할 수 있다. Preview가 생성되면 별도 URL로 후보 화면을 확인할 수 있다. 이 승인은 두 검토 후보에 한정한다. 두 후보의 검토 판정은 `NEEDS_WORK`다.

- [#45 검토 브랜치](https://github.com/breadday/CherryPulse-KR-01/tree/review/ai5-needs-work-45)
- [#46 검토 브랜치](https://github.com/breadday/CherryPulse-KR-01/tree/review/ai5-needs-work-46)
- [모바일용 결과 문서](https://github.com/breadday/CherryPulse-KR-01/blob/review/ai5-needs-work-45/docs/AI5-REVIEW-45-46.md)

게시 후 Vercel에서 두 Preview의 READY 상태를 확인했다. 다음 주소는 해당 후보를 배포한 고정 URL이다.

| 후보 | 확인한 배포 커밋 | 휴대폰 미리보기 |
| --- | --- | --- |
| #45 | `27d3effbccda8713d29cf945dca77c26662772cc` | [#45 화면 열기](https://cherryplus-ui-preview-c6mzsxg85-breadday99-3014.vercel.app) |
| #46 | `bf0c34f97b902a927ad26741712c63e0a49341f4` | [#46 화면 열기](https://cherryplus-ui-preview-kqclg8pne-breadday99-3014.vercel.app) |

두 배포 커밋에서 GitHub Actions 실행은 조회되지 않았다. READY는 Vercel 배포 상태이며 휴대폰 기능 검사는 별도다.
