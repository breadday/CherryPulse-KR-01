# 브라우저 보드 초안 손상 복구

`cherrypulse-board-draft-v1`을 읽을 때 종목·패턴 배열의 `null`, 원시값, 배열과 렌더링에 필요한 필드가 손상된 객체를 화면에서 제외한다. 같은 종목 코드나 패턴 ID가 여럿이면 해당 식별자의 모든 항목을 카드와 연결 선택지에서 제외한다. 고유한 정상 항목은 저장된 순서로 표시한다. 숨겨진 패턴으로 향하는 연결은 화면에서 미연결로 표시한다. 저장 문자열과 연결 정보는 그대로 보존한다. 숫자형 패턴 기준값을 지원하며, 백업 파일에는 기존 전체 스키마와 연결 검증을 적용한다.

저장 키가 없는 경우에는 새 보드로 시작한다. 저장된 JSON이나 최상위 구조, 배열 항목이 손상되었거나 중복 식별자를 발견했거나 저장소 읽기가 실패하면 `notice`에 한국어 복구 안내를 표시한다. 안내에는 저장 문자열이나 읽기 예외 메시지를 포함하지 않는다. 복구 중에는 일반 편집·등록·가져오기·연결·보관·토글·버전 저장, 서버 저장·재시도·서버 초안으로 교체, 전체 보드 백업 내보내기를 차단한다.

**가져오기·내보내기·백업 → 전체 보드 초안 백업·복원**에서 유효한 JSON 파일을 검사하고 복원을 확인한다. 확인 시 검사 기준이 된 저장 문자열과 현재 값을 비교한다. 최초 읽기에 실패한 경우에는 백업 검사 단계에서 저장소에 다시 접근할 수 있어야 한다. 복원 쓰기가 성공하면 일반 저장을 재개한다. 저장에 실패하면 복구 상태를 유지한다.

기존 버전 폼에서 매수 패턴에는 `BUY_PRICE_AT_OR_BELOW`와 `LIMIT`을 각각 단일 선택지로 표시한다. 신규 매수 패턴과 같은 10만원 목표가 상한을 적용한다. 손절 패턴의 버전 폼은 `PRICE_AT_OR_BELOW`와 `AVERAGE_COST_DROP`, 시장가와 지정가 선택을 지원한다. 신규 손절 폼과 버전 폼은 빈 종류나 해당 폼에서 지원하지 않는 종류를 저장 전에 거부한다. 새 버전은 기존 계열에 추가되며 종목의 기존 연결을 유지한다.

## 인계 당시 기록

기준 보존 후보는 `4061d5582557dadeafe032a32861ea77176767eb`의 세 파일이다. 인계 자료에 따르면 `evidence.json`의 최종 `tests-1`에 candidate와 baseline 각각 143건의 집계와 기존 후보 회귀 14건의 TAP 발췌가 있었다. 인계 자료에는 파일·패치 해시와 적용 가능 여부 검사, 후보 회귀 14건의 별도 재실행, 중복 종목이 있는 초안의 일반 저장과 빈 종류의 버전 저장에 대한 실패 재현이 기록되어 있다. 인계 당시 별도 검토 판정은 `NEEDS_WORK`였다.

실행기의 baseline은 후보 코드에 기존 원본 테스트를 적용한 검사다. 기존 129건은 `cloud/worker.test.mjs`와 `web/board/*.test.js`의 부분 집계다.

## 이번 후보의 회귀 검사

`web/board/board-corruption.test.js`의 기존 회귀 14건을 유지했다. 아래 회귀는 실제 `board.js`를 Node VM에서 로드해 DOM·저장소·서버 클라이언트 대역에 이벤트를 전달한다. 이번 실행기 기록은 전체 집계만 제공하므로 아래 개별 회귀의 TAP 결과는 미확인이다.

- `select assignment clears a missing option without changing input assignment`
- `buy versions keep the buy kind, fixed LIMIT contract and existing linkage across reload`
- `PRICE_AT_OR_BELOW: stop version keeps its kind and order type across reload`
- `AVERAGE_COST_DROP: stop version keeps its kind and order type across reload`
- `forced pattern submissions reject empty, unsupported and cross-family kinds`
- `duplicate symbol codes: cards and events preserve the raw draft until explicit recovery`
- `duplicate pattern IDs: cards and events preserve the raw draft until explicit recovery`
- `mixed unique and duplicate records: cards and events preserve the raw draft until explicit recovery`

## 이번 실행기 기록과 인계 상태

| 항목 | 기록 |
| --- | --- |
| 격리 Node candidate 최종 집계 | 첨부 실행기 기록에 151건, 종료 코드 `0`. |
| 격리 Node baseline 최종 집계 | 첨부 실행기 기록에 143건, 종료 코드 `0`. |
| 별도 검토 | 첨부 판정 `NEEDS_WORK`. 검토 지적은 실행기 집계의 문서 반영과 종료 댓글·준비 artifact의 근거 연결이었다. 이 문서 보완 후 재검토 결과는 미확인. |
| 문서 보완 후 실행기 재검사 | 이 응답에서는 실행하지 않았다. 위 집계는 첨부 기록의 결과다. |
| patch SHA256 | 미확인. |
| 준비 artifact와 종료 댓글 | 생성 여부, 식별자와 링크 미확인. |
| `--hold-publication`의 `LOCAL_READY` / `HELD` | 실행기 상태 미확인. |
| BROWSER-01 | 추후 확인. |

종료 댓글과 준비 artifact에서 참조할 검사·검토 근거는 [이번 실행기 기록과 인계 상태](#이번-실행기-기록과-인계-상태)에 모았다. 실제 인계에 쓰는 실행기 기록과 patch SHA256, 준비 artifact의 식별자는 확인된 값으로 연결한다.

후보 범위는 `web/board/board.js`, `web/board/board-corruption.test.js`, `docs/BOARD-DRAFT-CORRUPTION-RECOVERY.md`다. 이번 검토 보완은 이 문서에 첨부 실행기 기록과 인계 상태를 반영한다.


## 2026-12-02 인수 후 직접 보완·오프라인 검증

사용자가 제공한 CherryPulse-50-candidate.zip의 보존 소스와 테스트를 기존 P1~P4 인계 코드 8757e897a76892b3ff6cd3e4fc77ccfdc9e60302에 적용했다. 원래 실행기의 NEEDS_WORK 종료 기록을 변경한 것이 아니다.

- renderBuyPatterns의 제목에도 기존 patternVersion 함수를 사용해 버전 없는 기존 패턴은 v1, 새 버전은 v2 등으로 표시했다.
- 같은 이름·조건 두 버전을 만들고 각각 비활성화·재활성화하며 선택하지 않은 버전과 종목 연결은 유지되는 회귀를 추가했다. 저장 후 재로드도 검사한다.
- 새 회귀는 수정 전 버전 표시 누락으로 실패했고, 한 줄 수정 후 통과했다.
- 보존한 기존 회귀 22건과 추가 회귀 1건을 포함해 board-corruption 23건이 실행됐다. P5와 기존 buy-preview를 포함한 집중 검사 39건 및 전체 Worker·보드 검사 163건이 통과했다.
- 비교용으로 이번 수정이 전혀 없는 P1~P4 코드의 기존 검사 129건도 직접 실행해 통과했다. 이는 예전 실행기의 baseline 집계와 별개다.
- Node v24.22.3. 명령: node --test --test-reporter=tap cloud/worker.test.mjs web/board/*.test.js.
- 이번 검토와 실행은 ChatGPT의 직접 소스 검토·오프라인 검사다. 새 독립 검토나 AI5 실행기 ready.json, LOCAL_READY 판정을 생성했다고 주장하지 않는다.
- 원격 게시·CI·실브라우저·운영 배포는 미실행이다. 별도 SHA-256 보고서는 인수 필수 조건에서 제외한다. Git 커밋과 패치·소스·TAP를 함께 인계한다.
