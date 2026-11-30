const CherryReservations = {
  attach({edit,sessionChanged}) {
    const el = id => document.getElementById(id);
    let signed = false, pending = false, generation = 0;
    let epoch = 0, locked = false, loginButton, logoutEvent;
    let scheduledPaperAvailable = false;
    const authenticationLost = Symbol();
    const currentSession = captured => captured === epoch && !locked;
    const messages = {401:"보드 PIN 로그인이 필요합니다.",403:"요청 출처를 확인하세요.",404:"예약을 찾을 수 없습니다.",
      409:"같은 예약이 있거나 상태가 변경됐습니다. 목록에서 최신 예약을 선택하세요.",
      422:"종목·수량·가격과 미래 KRX 영업일을 확인하세요.",429:"로그인 시도가 많습니다. 잠시 후 다시 시도하세요."};
    async function api(method,body,path="/api/reservations") {
      const response = await fetch(path,{method,credentials:"same-origin",cache:"no-store",
        headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined,
        redirect:"error",signal:AbortSignal.timeout(18000)});
      if (!response.ok) {
        const result = await response.json().catch(()=>({}));
        throw Object.assign(new Error(result.error),{status:response.status});
      }
      return response.json();
    }
    function session(active) {
      signed = active;
      el("reservation-login").hidden = active;
      el("reservation-tools").hidden = !active;
      if (!active) el("reservation-list").replaceChildren();
      sessionChanged(active);
    }
    function lock(message) {
      ++epoch;
      locked = true;
      pending = false;
      scheduledPaperAvailable = false;
      if (loginButton) loginButton.disabled = false;
      loginButton = undefined;
      el("reservation-status").textContent = message;
      session(false);
    }
    function error(e,message=messages[e.status] || "서버 응답을 확인하지 못했습니다. 다시 조회하세요.") {
      if (e.status===401) lock(message);
      else el("reservation-status").textContent = message;
    }
    function paperSection(item,row,renderEpoch) {
      const order=row.paperOrder, d=row.details;
      const age=Date.now()-Date.parse(d.date+"T"+d.time+"+09:00");
      const eligible=["dry_run","due"].includes(row.status) && d.type==="지정가" && age>=0 && age<120000;
      if (!order && (!eligible || row.autoApproved)) return;
      const states={accepted:"접수",unfilled:"미체결",partial:"부분체결",filled:"완전체결",rejected:"거절",cancelled:"취소 완료",unknown:"접수 확인 필요"};
      const time=value=>value?new Date(value).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hour12:false})+" KST":"미확인";
      if (order) {
        for (const text of ["키움 모의주문 · "+(states[order.state] || "접수 확인 필요"),
          "작업 시작 "+time(order.startedAt)+" · 전송 "+time(order.sentAt),
          "응답 수신 "+time(order.receivedAt)+" · 키움 접수 "+time(order.acceptedAt)+(order.acceptedSource?" ("+order.acceptedSource+")":""),
          "주문번호 "+(order.number || "미확인")+(order.linkedNumber?" · 연결 주문번호 "+order.linkedNumber:"")+" · 체결 "+(order.executed==null?"미확인":order.executed+"주")+" · 잔량 "+(order.remaining==null?"미확인":order.remaining+"주")]) {
          const p=document.createElement("p");p.textContent=text;item.append(p);
        }
        if (["filled","rejected","cancelled"].includes(order.state)) return;
      }
      const button=document.createElement("button");
      button.type="button";button.className="btn secondary";
      button.textContent=order?"키움 주문내역 대조":"이 예약 모의전송 사전확인";
      item.append(button);
      const call=(action,extra={})=>api("POST",{id:row.id,version:row.version,...extra},"/api/paper-orders?action=reservation-"+action);
      button.onclick=async ()=>{
        if (!currentSession(renderEpoch) || pending) return;
        pending=true;button.disabled=true;
        try {
          if (order) {
            const result=await call("refresh");
            if (!currentSession(renderEpoch)) return;
            if (result.candidates?.length) {
              const choices=result.candidates.map(c=>c.number+" ("+c.time+")").join("\n");
              const number=window.prompt("키움 주문내역과 대조한 주문번호를 입력하세요.\n"+choices);
              if (!currentSession(renderEpoch) || !result.candidates.some(c=>c.number===number)) return;
              const saved=await call("refresh",{number});
              if (!currentSession(renderEpoch)) return;
              if (!saved.matched) {
                el("reservation-status").textContent="대조할 주문내역이 변경됐습니다. 다시 조회하세요.";
                return;
              }
            } else if (!result.matched) {
              el("reservation-status").textContent="키움 내역에서 일치하는 주문을 찾지 못했습니다. 기존 상태를 유지합니다.";
              return;
            }
          } else {
            const {confirmation}=await call("preview");
            if (!currentSession(renderEpoch) || !confirmation || !window.confirm([d.name,d.code,d.side,d.qty+"주",d.price+"원",d.date,d.time+" KST"].join(" · ")+"\n이 예약 한 건을 키움 모의계좌에 전송할까요?")) return;
            if (!currentSession(renderEpoch)) return;
            await call("submit",{confirmation});
          }
          if (currentSession(renderEpoch)) await refresh();
        } catch(e) {
          if (!currentSession(renderEpoch)) return;
          if (e.status===401) {
            error(e);
            return;
          }
          await refresh();
          if (currentSession(renderEpoch)) el("reservation-status").textContent=e.message || "응답 미확인 · 예약 목록에서 주문 상태를 확인하세요.";
        } finally {
          if (currentSession(renderEpoch)) {
            pending=false;
            button.disabled=false;
          }
        }
      };
    }
    function render(rows,renderEpoch) {
      const list = el("reservation-list");
      list.replaceChildren();
      for (const row of rows) {
        const d = row.details;
        const item = document.createElement("div");
        item.className = "draft-row reservation-card";
        item.dataset.status = row.status;
        const header = document.createElement("div");
        header.className = "reservation-header";
        const name = document.createElement("strong");
        name.textContent = d.name;
        const code = document.createElement("small");
        code.textContent = d.code;
        const badge = document.createElement("span");
        badge.className = "reservation-state";
        badge.textContent = {scheduled:"예약 대기",due:"실행 시각 도달",dry_run:"실행 모의 검증 완료",error:"오류",expired:"만료",cancelled:"취소"}[row.status] || "상태 미확인";
        const side = document.createElement("span");
        side.className = "reservation-side";
        side.dataset.side = d.side;
        side.textContent = d.side === "매수" || d.side === "매도" ? d.side : "구분 미확인";
        header.append(side,name,code,badge);
        const schedule = document.createElement("p");
        schedule.className = "reservation-time";
        schedule.textContent = "실행 예정 "+d.date+" "+d.time+" KST";
        const terms = document.createElement("p");
        terms.textContent = [d.side+" "+d.qty.toLocaleString("ko-KR")+"주",d.type+(d.price===null?"":" "+d.price.toLocaleString("ko-KR")+"원")].join(" · ");
        item.append(header,schedule,terms);
        if (row.autoApproved) {
          const approval=document.createElement("p");
          approval.textContent="키움 모의계좌 · 예약 시각 자동 전송 승인";
          item.append(approval);
        }
        if (row.processedAt) {
          const processed = document.createElement("p");
          const time = new Date(row.processedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
          processed.textContent = "처리 시각 "+time+" KST · DRY_RUN"+(row.paperOrder?"":" · 주문 전송 없음");
          if (row.errorCode) processed.textContent += " · "+row.errorCode;
          item.append(processed);
        }
        if (row.status==="scheduled") {
          const change = document.createElement("button"), cancel = document.createElement("button");
          change.className = cancel.className = "btn secondary";
          change.textContent = "서버 예약 수정";
          change.onclick = () => {if (currentSession(renderEpoch)) edit(row);};
          cancel.textContent = "서버 예약 취소";
          cancel.onclick = () => {
            if (!currentSession(renderEpoch)) return;
            if (confirm([name.textContent,code.textContent,schedule.textContent,terms.textContent].join(" · ")+"\n예약을 취소할까요?") && currentSession(renderEpoch)) {
              return mutate("DELETE",{id:row.id,version:row.version});
            }
          };
          item.append(change," ",cancel);
        }
        paperSection(item,row,renderEpoch);
        list.append(item);
      }
      el("reservation-status").textContent = "서버 예약 "+rows.length+"건";
    }
    async function refresh(afterLogin=false) {
      const captured = epoch;
      if (!currentSession(captured)) return;
      const current = ++generation;
      try {
        const {rows,scheduledPaperAvailable:available} = await api("GET");
        if (!currentSession(captured) || current!==generation) return;
        scheduledPaperAvailable=available===true;
        session(true);
        if (!currentSession(captured) || current!==generation) return;
        render(rows,captured);
        return rows;
      } catch(e) {
        if (!currentSession(captured) || current!==generation) return;
        const message = afterLogin
          ? (e.status===401
            ? "PIN은 확인됐지만 로그인 세션이 유지되지 않았습니다. 이 사이트의 쿠키를 허용한 뒤 다시 로그인하세요."
            : "PIN은 확인됐지만 예약 목록 조회에 실패했습니다. 서버 예약 조회를 다시 눌러주세요.")
          : undefined;
        if (e.status!==401) el("reservation-list").replaceChildren();
        error(e,message);
        return e.status===401 ? authenticationLost : false;
      }
    }
    async function mutate(method,body) {
      const captured = epoch;
      if (!currentSession(captured)) return false;
      if (pending) {
        el("reservation-status").textContent="이전 요청을 처리 중입니다. 잠시 후 다시 시도하세요.";
        return false;
      }
      pending = true;
      try {
        await api(method,body);
        if (!currentSession(captured)) return false;
        const result = await refresh();
        return currentSession(captured) || (result===authenticationLost && epoch===captured+1);
      } catch(e) {
        if (!currentSession(captured)) return false;
        if (e.status===409) {
          const rows=await refresh();
          if (!currentSession(captured)) return false;
          if (method==="POST" && Array.isArray(rows)) {
            const fields=["code","side","qty","type","price","date","time"];
            const match=rows.find(row=>row.status!=="cancelled" && fields.every(k=>row.details[k]===body.details[k]));
            if (match) {
              el("reservation-status").textContent="같은 조건의 예약이 이미 서버 예약 목록에 있습니다. 수량이나 가격을 바꾸려면 해당 예약의 수정을 누르세요.";
              return false;
            }
          }
        }
        error(e);
        return false;
      } finally {
        if (currentSession(captured)) pending=false;
      }
    }
    el("reservation-login").onsubmit = async event => {
      event.preventDefault();
      if (pending || logoutEvent) return;
      const field = el("reservation-pin"), pin = field.value;
      const captured = ++epoch;
      pending = true;
      const button = event.currentTarget.querySelector("button");
      loginButton = button;
      button.disabled = true;
      el("reservation-status").textContent = "보드 PIN 확인 중…";
      try {
        const data = await api("POST",{action:"unlock",pin},"/api/device-pin");
        if (captured!==epoch) return;
        locked = false;
        window.dispatchEvent(new CustomEvent("device-unlocked",{detail:data.ticket}));
        if (!currentSession(captured)) return;
        session(true);
        if (!currentSession(captured)) return;
        const rows = await refresh(true);
        if (Array.isArray(rows) && currentSession(captured)) field.value = "";
      } catch(e) {
        if (captured!==epoch) return;
        if (e.status===401) {
          error(e,"등록된 기기의 6자리 PIN이 일치하지 않거나 이 브라우저가 미등록 상태입니다. 계좌·보유종목에서 기기를 연결하세요.");
          if (epoch===captured+1) {
            field.focus();
            field.select();
          }
        } else if (e.status===429) {
          error(e,"이 기기의 PIN 인증이 잠겼습니다. 계좌·보유종목에서 기기를 다시 등록하세요.");
        } else if (e.status===422) {
          error(e,"등록 기기의 PIN은 숫자 6자리입니다.");
        } else error(e);
      } finally {
        if (captured===epoch) {
          pending=false;
          button.disabled=false;
          loginButton=undefined;
        }
      }
    };
    el("reservation-logout").onclick = async () => {
      if (logoutEvent) return;
      const event = new Event("unified-locked");
      logoutEvent = event;
      const captured = epoch+1;
      lock("로그아웃 중…");
      window.dispatchEvent(event);
      try {
        await api("POST",{action:"logout"});
        if (captured===epoch) el("reservation-status").textContent="로그아웃했습니다.";
      } catch(e) {
        if (captured===epoch) el("reservation-status").textContent="이 화면을 잠갔습니다. 서버 세션 해제는 확인되지 않았습니다.";
      } finally {logoutEvent=undefined;}
    };
    window.addEventListener("device-unlocked",()=>{
      if (pending || logoutEvent) return;
      ++epoch;
      locked=false;
      refresh();
    });
    window.addEventListener("unified-locked",event=>{
      if (event!==logoutEvent || !logoutEvent) lock("잠겼습니다. 보드 PIN으로 로그인하세요.");
    });
    window.addEventListener("pin-rotated",()=>lock("새 PIN으로 로그인하세요."));
    el("reservation-refresh").onclick = () => {if (!pending) return refresh();};
    window.setInterval(() => {
      if (signed && !pending && !document.hidden && location.hash==="#orders") refresh();
    },15000);
    window.addEventListener("pageshow",()=>{if (!pending) refresh();});
    document.addEventListener("visibilitychange",()=>{if (!pending && !document.hidden && signed) refresh();});
    return {signedIn:()=>signed, canSchedulePaper:()=>signed && scheduledPaperAvailable, save:(id,version,details,approvePaper=false)=>mutate(version?"PATCH":"POST",{id,version,details,...(approvePaper?{approvePaper:true}:{})})};
  }
};
