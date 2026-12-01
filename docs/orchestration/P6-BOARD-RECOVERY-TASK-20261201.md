# P6 즉시 개발 작업지시서 — 손상된 보드 초안으로 인한 화면 중단 방지

작성: 2026-12-01 KST.

## 근거

사용자가 토큰 만료 전에 실제 작업지시를 내려 개발을 진행하라고 요청했다. 토큰 종류·만료 시각은 확인되지 않았으며 인증정보 변경을 전제로 하지 않는다.

AI5 #41 최신 관측은 WAITING / active_issue=null, heartbeat 21:57:33 KST. #48은 LOCAL_READY/HELD 및 검토 UNCLEAR이며 원본 후보 전달·신규11건 최종 실행 근거 확보가 남아 있다. 이 작업은 P5와 다른 파일을 수정한다.

기준 전달 브랜치 feat/reservation-retrieval-status-20261201, 코드 포함 직전 HEAD 0fe3efeb59158e5ab4b288338236e9a5ada3e0e4. 이 지시서 게시 후 작업 JSON에는 지시서가 포함된 새 정확한 HEAD를 지정한다.

현재 코드와 기존 board.test.js의 VM/DOM 대역을 이용한 재현:

| 입력 | 실제 결과 |
|---|---|
| symbols:[null], patterns:[] | TypeError: Cannot read properties of null (reading archived) |
| symbols:[], patterns:[null] | TypeError: Cannot read properties of null (reading kind) |

## 실행 지시

P6 제품 오류 수정: 브라우저 보드 초안 cherrypulse-board-draft-v1에 symbols:[null],patterns:[]가 있으면 board.js 초기 render에서 archived 접근 TypeError, symbols:[],patterns:[null]이면 kind 접근 TypeError로 전체 화면이 멈춘다. 현재 원격 P1~P4 전달 소스를 기준으로 이 두 재현과 배열 안의 비객체/배열 항목을 방어하라. 정상 종목·패턴의 순서/연결/화면 동작은 보존하고 손상 항목만 렌더 대상에서 분리하라. 원본 localStorage 문자열은 읽기만으로 변경·삭제·자동 초기화하지 말고, 손상된 JSON/최상위 구조/항목이 있거나 저장소 읽기 실패가 있으면 기존 notice에 원문 없는 한국어 복구 안내를 표시하고 일반 편집·추가·삭제·자동 저장이 원문을 덮어쓰지 못하게 하라. 정상 부분을 보여줄 수 없는 최상위 손상도 빈 정상 보드로 오인해 저장하면 안 된다. 기존 명시적 백업 복원은 유효성 확인과 사용자 확인을 거친 기존 경로를 보존하고, 복원 이후만 정상 쓰기로 복귀시켜라. 정상 초안에는 기존 다중 탭 동시 변경 차단과 저장 실패 처리를 유지하라. P5 buy-preview.js/신규11건 후보는 읽거나 재생성/병합하지 말고 수정하지 않는다. 예약·인증 관련 P1~P4 파일도 수정하지 않는다. 수정 허용은 web/board/board.js, 새 web/board/board-corruption.test.js, docs/BOARD-DRAFT-CORRUPTION-RECOVERY.md 세 파일뿐이다. 기존 board.test.js와 모든 원본 테스트는 바꾸지 마라. 새 테스트는 실제 board.js를 Node VM과 DOM/storage 대역으로 실행하여 null/primitive/array 혼재, 정상 종목·패턴 보존, 원문 바이트 불변, 손상 중 일반 저장 차단, 잘못된 JSON/최상위 구조/읽기 실패, 정상 초안 편집과 유효 백업의 명시적 복원 후 쓰기 재개를 검증하라. 외부 브라우저·API·브로커·주문·운영DB·인증·의존성 설치는 하지 않는다. 실행기가 실제 실행한 최종 candidate/baseline 검사와 새 테스트 실행 근거를 구별해 docs에 기록하고, 근거 없는 통과 건수나 전체 완료를 쓰지 마라. 기존 129는 cloud/worker.test.mjs와 web/board/*.test.js 부분 집계이며 실행기의 전체 web/cloud 검사 수는 실제 결과를 사용한다. --hold-publication에서 구현→격리 검사→별도 검토→필요한 최소 수정→LOCAL_READY로 끝낸다. PR/브랜치 자동 게시·배포·main 병합·감시기 재설정은 하지 않는다. 종료 댓글은 실제 수정 파일·patch SHA256·검사 건수·검토 결과·준비 artifact를 명시한다. BROWSER-01은 추후 확인이고 이번 오프라인 작업의 차단이 아니다. 실패한 #45/#46과 완료된 #48을 재실행하지 않는다. 토큰 원문·개인 경로·journal 원문을 문서나 댓글에 포함하지 않는다. 토큰/런타임 오류가 실제 발생하면 고정 오류코드와 단계만 남기고 유료 API 전환이나 인증 자동 변경을 하지 않는다.

## 완료 기준

정상 목록 표시와 손상 원문 보존, 일반 저장 차단 및 명시적 복원 경로의 회귀를 실제 검사한다. LOCAL_READY는 로컬 후보 종료이며 게시·서비스 반영 완료가 아니다. 결과는 지정 docs에 기록하고 준비 artifact와 해시로 전달한다. 이미 존재하는 P5 후보는 새로 만들거나 완료 처리하지 않는다.
