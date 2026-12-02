# 매수 미리보기 입력 검증 통일

## 재현과 변경

원격 `eb244a6`의 제공 소스를 기준으로 작성한 독립 P5 후보다.

```js
const patterns = [{
  id: "buy", name: "매수", kind: "BUY_PRICE_AT_OR_BELOW",
  threshold: "50000", orderType: "LIMIT",
}];
previewBuy(patterns, "0x10");
previewSymbol({buyPatternId: "buy"}, patterns, "0x10", "");
```

원본의 전체 미리보기는 `"0x10"`을 16으로 변환해 `ok: true`와 매수 hit를 반환한다. 종목별 미리보기는 같은 입력에 `ok: false`와 입력 가격 안내를 반환한다. 수정 후보에서 전체 미리보기는 `PRICE_INVALID`와 빈 `hits`를 반환하고 종목별 미리보기는 기존 입력 가격 안내를 반환한다.

두 함수는 가격과 패턴 기준값에 같은 검증을 사용한다. 양의 유한 숫자와 `50000`, `.5`, `5e4` 같은 십진수 문자열을 허용한다. 빈 문자열, 공백, 0, 음수, `NaN`, `Infinity`, `0x10`, `0b10`, `0o10`, `null`, 불리언, 배열과 객체는 거부한다. 종목별 비율 손절의 평균 매수가에도 같은 검증을 적용한다. 두 함수는 손상된 패턴 목록 항목을 건너뛰고 유효한 패턴을 평가한다.

전체 매수 미리보기는 기존대로 주문 방식과 관계없이 활성 매수 패턴의 가격 조건을 확인한다. 종목별 매수 연결은 `LIMIT`을 요구한다. 매수 목표가 상한은 100,000원이다. 매수와 가격 손절은 현재가가 기준값과 같을 때도 조건을 충족한다. 비활성 패턴은 평가에서 제외한다. 비율 손절에는 `0 < threshold < 1`과 유효한 평균 매수가가 필요하다.

## 새 회귀 검사

`web/board/buy-preview-input.test.js`에 정의한 `node:test` 검사 이름이다.

- `both previews reject the original hexadecimal mismatch`
- `both previews accept decimal and scientific notation at inclusive boundaries`
- `both previews reject nondecimal and nonpositive or nonfinite prices`
- `both previews reject prices that require type coercion`
- `invalid thresholds and damaged entries leave valid patterns evaluable`
- `inactive linked patterns are excluded from evaluation`
- `buy target cap is inclusive and independent of current-price validity`
- `aggregate hits include MARKET and omitted order types while linked buys require LIMIT`
- `symbol preview reports missing and wrong-kind links`
- `fixed stop includes its decimal threshold`
- `ratio stop requires a valid average and a threshold strictly between zero and one`

## 제공된 실행기 기록

| 실행기 항목 | 검사 | 종료 코드 | 기록된 검사 수 |
| --- | --- | --- | --- |
| 원본 (`baseline`) | Node | 0 | 97 |
| 검토 전 후보 (`candidate`) | Node | 0 | 97 |

제공된 기록에는 실행 명령과 개별 테스트 목록이 없어 검토 전 후보의 새 테스트 11개가 포함됐는지는 미확인이다. 별도 검토의 판정은 `NEEDS_WORK`였으며, 이번 수정 후보에는 검토에서 지적한 전체 미리보기의 주문 방식 필터 제거와 관련 단언 수정을 반영했다. 위 실행기 기록은 검토 전 후보에 해당한다.

## 미실행 및 미확인 항목

- 이번 응답에서 수정 후보의 Node 검사를 실행하지 않았다. 새 파일 포함 여부를 확인하는 명령은 `node --test web/board/buy-preview.test.js web/board/buy-preview-input.test.js`다. 실행 시 출력에 기록된 개별 테스트명을 위 목록과 대조하면 새 테스트의 실행 여부를 확인할 수 있다.
- `--hold-publication` 모드에서의 수정 후보 실행, 수정 후 재검토와 `LOCAL_READY` 보존 완료는 제공된 기록으로 확인할 수 없다.
- AI5 제품 반영과 실브라우저 인수는 미확인이다. BROWSER-01은 사용자 결정에 따라 추후 확인하며 이 오프라인 수정의 진행과 별개다.


## 2026-12-02 실제 후보 인수 및 직접 재검증

사용자가 제공한 CherryPulse-48-candidate.zip의 최종 buy-preview.js와 신규 테스트 원문을 그대로 적용했다. 기존 실행기 97건 집계로 신규 실행을 추정하지 않고 실제 실행했다.

- buy-preview-input.test.js의 신규 11건 전부 실행·통과.
- 기존 buy-preview.test.js 5건 및 보완한 보드 손상 복구 23건과 함께 집중 39건 통과.
- P1~P4 통합 기준에 P5/P6를 적용한 전체 Worker·보드 검사 163건 통과.
- 이번 입력 검증 소스와 신규 테스트는 인계 ZIP 대비 수정하지 않았다.
- Node v24.22.3. 집중 명령: node --test --test-reporter=tap web/board/board-corruption.test.js web/board/buy-preview.test.js web/board/buy-preview-input.test.js.
- 현재 근거는 ChatGPT의 직접 재검증이며 원래 AI5 실행기의 UNCLEAR 판정이나 HELD 기록을 소급 변경하지 않는다. 새 독립 검토·원격 CI·실브라우저·배포는 미실행이다.
