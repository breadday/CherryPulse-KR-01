if (!window.CherryAuth && window.parent && window.parent !== window) {
  try { window.CherryAuth = window.parent.CherryAuth; } catch { /* Separate origin. */ }
}
// One coordinator for the dashboard and its same-origin board iframe. Cookie-writing
// requests must finish (including their body) before another auth mutation starts.
if (!window.CherryAuth) window.CherryAuth = (() => {
  const versionKey = "cherryplus.auth.version";
  let serial = Promise.resolve(), localVersion = "initial", sequence = 0, fromStorage = false, resumeAllowed = true, coordinationFailed = false;
  const issued = new WeakMap();
  const browser = typeof navigator !== "undefined";
  function version() {
    if (coordinationFailed || (browser && typeof localStorage === "undefined")) throw new Error("AUTH_COORDINATION_UNAVAILABLE");
    return typeof localStorage === "undefined" ? localVersion : localStorage.getItem(versionKey) || "initial";
  }
  function current(token) { try { return version() === token; } catch { return false; } }
  try {localVersion=version();} catch {coordinationFailed=true;}
  function invalidate() {
    resumeAllowed=false;
    if (fromStorage) return;
    localVersion = typeof crypto !== "undefined" ? crypto.randomUUID() : Date.now()+":"+(++sequence);
    try { if (typeof localStorage !== "undefined") localStorage.setItem(versionKey, localVersion); } catch { coordinationFailed=true; }
  }
  window.addEventListener("unified-locked", invalidate);
  window.addEventListener("pin-rotated", invalidate);
  window.addEventListener("storage", event => {
    if (event.key !== versionKey && event.key !== null) return;
    let latest;
    try {latest=version();} catch {latest=null;}
    // Storage notifications can arrive after a newer login has begun. Only
    // a version change still present in storage can invalidate this document.
    if (latest!==null && ((event.key===versionKey && (event.newValue ?? "initial")!==latest) || latest===localVersion)) return;
    if (latest!==null) localVersion=latest;
    fromStorage = true;
    try { window.dispatchEvent(new CustomEvent("unified-locked")); } finally { fromStorage = false; }
  });
  function begin() {
    window.dispatchEvent(new CustomEvent("unified-locked"));
    return version();
  }
  function stale() { return Object.assign(new Error("STALE_AUTH"), {stale:true}); }
  function run(token, operation, mustRun=false) {
    const execute = async () => {
      if (!mustRun && !current(token)) throw stale();
      return operation();
    };
    // Web Locks serializes cookie writes across same-origin tabs as well as frames.
    // Unsupported/storage-blocked browsers may view the page, but cannot authenticate.
    // Register with the shared lock immediately. A page-local queue in front
    // of Web Locks can let a newer tab's login overtake this tab's logout.
    try {
      version();
      if (browser) {
        if (!navigator.locks) return Promise.reject(new Error("AUTH_COORDINATION_UNAVAILABLE"));
        return navigator.locks.request("cherryplus-auth-cookie", execute);
      }
    } catch (error) { return Promise.reject(error); }
    const task = serial.then(execute);
    serial = task.catch(() => {});
    return task;
  }
  function publish(ticket, token) {
    if (!current(token)) return false;
    const event = new CustomEvent("device-unlocked", {detail:ticket});
    resumeAllowed=true;
    issued.set(event, token);
    window.dispatchEvent(event);
    return true;
  }
  async function request(token, url, options, mustRun=false) {
    return run(token, async () => {
      const response = await fetch(url, {...options, signal:undefined, credentials:"same-origin"});
      const body = response.status===204 ? {} : await response.json();
      return {ok:response.ok, status:response.status, json:async()=>body};
    }, mustRun);
  }
  return {begin, current, canResume:()=>resumeAllowed, token:version, run, request, publish, accepts:event=>issued.has(event) && current(issued.get(event))};
})();
const CherryReservations = {
  attach({edit,sessionChanged}) {
    const el = id => document.getElementById(id);
    const auth = window.CherryAuth;
    let signed = false, pending = false, generation = 0, epoch = 0, blocked = !auth.canResume();
    const capture = () => ({epoch, token:auth.token()});
    const current = state => state.epoch === epoch && auth.current(state.token);
    let scheduledPaperAvailable=false, lastReceived=null;
    function showRetrieval(state) {
      const node=el("reservation-sync");
      if (node.dataset) node.dataset.state=state;
      const labels={idle:"예약 목록 조회 전",loading:"예약 목록 조회 중…",ready:"예약 목록 수신 완료",error:"예약 목록 조회 실패 · 현재 상태 미확인",locked:"잠금 · 다시 로그인한 뒤 목록을 조회하세요."};
      const time=lastReceived===null ? "" : " · 마지막 성공 수신 "+new Date(lastReceived).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hour12:false})+" KST";
      node.textContent=labels[state]+time;
    }
    showRetrieval("idle");
    const messages = {401:"보드 PIN 로그인이 필요합니다.",403:"요청 출처를 확인하세요.",404:"예약을 찾을 수 없습니다.",
      409:"같은 예약이 있거나 상태가 변경됐습니다. 목록에서 최신 예약을 선택하세요.",
      422:"종목·수량·가격과 미래 KRX 영업일을 확인하세요.",429:"로그인 시도가 많습니다. 잠시 후 다시 시도하세요."};
    async function api(method,body,path="/api/reservations",cookieWrite=false) {
      const response = await fetch(path,{method,credentials:"same-origin",cache:"no-store",
        headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined,
        redirect:"error",signal:cookieWrite?undefined:AbortSignal.timeout(18000)});
      if (!response.ok) {
        const result = await response.json().catch(()=>({}));
        throw Object.assign(new Error(result.error),{status:response.status});
      }
      return response.json();
    }
    function session(active) {
      signed = active;
      if (!active) {scheduledPaperAvailable=false;lastReceived=null;showRetrieval("locked");}
      el("reservation-login").hidden = active;
      el("reservation-tools").hidden = !active;
      if (!active) el("reservation-list").replaceChildren();
      sessionChanged(active);
    }
    function error(e) {
      if (e.status===401) {blocked=true; pending=false; ++epoch; ++generation; session(false);}
      el("reservation-status").textContent = messages[e.status] || "서버 응답을 확인하지 못했습니다. 다시 조회하세요.";
    }
    function paperSection(item,row) {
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
        if (pending || !signed || blocked) return;
        const state=capture();
        pending=true;button.disabled=true;
        try {
          if (order) {
            const result=await call("refresh");
            if (!current(state)) return;
            if (result.candidates?.length) {
              const choices=result.candidates.map(c=>c.number+" ("+c.time+")").join("\n");
              const number=window.prompt("키움 주문내역과 대조한 주문번호를 입력하세요.\n"+choices);
              if (!result.candidates.some(c=>c.number===number)) return;
              const saved=await call("refresh",{number});
              if (!current(state)) return;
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
            if (!current(state)) return;
            if (!confirmation || !window.confirm([d.name,d.code,d.side,d.qty+"주",d.price+"원",d.date,d.time+" KST"].join(" · ")+"\n이 예약 한 건을 키움 모의계좌에 전송할까요?")) return;
            if (!current(state)) return;
            await call("submit",{confirmation});
            if (!current(state)) return;
          }
          if (current(state)) await refresh();
        } catch(e) {
          if (!current(state)) return;
          await refresh();
          if (!current(state)) return;
          el("reservation-status").textContent=e.message || "응답 미확인 · 예약 목록에서 주문 상태를 확인하세요.";
        } finally {if (current(state)) {pending=false;button.disabled=false;}}
      };
    }
    function render(rows) {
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
          const state=capture();
          change.onclick = () => {if (current(state) && signed && !blocked) edit(row);};
          cancel.textContent = "서버 예약 취소";
          cancel.onclick = () => {
            if (!current(state) || !signed || blocked) return;
            if (confirm([name.textContent,code.textContent,schedule.textContent,terms.textContent].join(" · ")+"\n예약을 취소할까요?")) mutate("DELETE",{id:row.id,version:row.version});
          };
          item.append(change," ",cancel);
        }
        paperSection(item,row);
        list.append(item);
      }
      el("reservation-status").textContent = "서버 예약 "+rows.length+"건";
    }
    async function refresh(afterLogin=false) {
      if (blocked) return false;
      const state=capture(), query = ++generation;
      showRetrieval("loading");
      try {
        const {rows,scheduledPaperAvailable:available} = await api("GET");
        if (query!==generation || !current(state)) return;
        scheduledPaperAvailable=available===true;
        session(true);
        render(rows);
        lastReceived=Date.now();
        showRetrieval("ready");
        return rows;
      } catch(e) {
        if (query!==generation || !current(state)) return;
        el("reservation-list").replaceChildren();
        error(e);
        if (e.status!==401) showRetrieval("error");
        if (afterLogin===true) {
          el("reservation-status").textContent = e.status===401
            ? "PIN은 확인됐지만 로그인 세션이 유지되지 않았습니다. 이 사이트의 쿠키를 허용한 뒤 다시 로그인하세요."
            : "PIN은 확인됐지만 예약 목록 조회에 실패했습니다. 서버 예약 조회를 다시 눌러주세요.";
        }
        return false;
      }
    }
    async function mutate(method,body) {
      if (blocked) return false;
      const state=capture();
      if (pending) {
        el("reservation-status").textContent="이전 요청을 처리 중입니다. 잠시 후 다시 시도하세요.";
        return false;
      }
      pending = true;
      try {
        await api(method,body);
        if (!current(state)) return false;
        await refresh();
        return current(state) && signed;
      } catch(e) {
        if (!current(state)) return false;
        if (e.status===409) {
          const rows=await refresh();
          if (!current(state)) return false;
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
      } finally {if (current(state)) pending=false;}
    }
    el("reservation-login").onsubmit = async event => {
      event.preventDefault();
      const field = el("reservation-pin"), pin = field.value;
      if (pending) return;
      let state;
      try { auth.begin(); state=capture(); } catch { error({}); return; }
      pending = true;
      const button = event.currentTarget.querySelector("button");
      button.disabled = true;
      el("reservation-status").textContent = "보드 PIN 확인 중…";
      try {
        const data = await auth.run(state.token,()=>api("POST",{action:"unlock",pin},"/api/device-pin",true));
        if (!current(state)) return;
        blocked=false;
        auth.publish(data.ticket,state.token);
        if (!current(state)) return;
        session(true);
        if (await refresh(true)) field.value = "";
      } catch(e) {
        if (!current(state) || e.stale) return;
        error(e);
        if (e.status===401) {
          el("reservation-status").textContent = "등록된 기기의 6자리 PIN이 일치하지 않거나 이 브라우저가 미등록 상태입니다. 계좌·보유종목에서 기기를 연결하세요.";
          field.focus(); field.select();
        } else if (e.status===429) {
          el("reservation-status").textContent="이 기기의 PIN 인증이 잠겼습니다. 계좌·보유종목에서 기기를 다시 등록하세요.";
        } else if (e.status===422) {
          el("reservation-status").textContent = "등록 기기의 PIN은 숫자 6자리입니다.";
        }
      } finally {
        // 401 may invalidate this epoch; only the active form attempt can release it.
        if (auth.current(state.token)) {pending=false; button.disabled=false;}
      }
    };
    el("reservation-logout").onclick = async () => {
      let state;
      try {auth.begin(); state=capture();} catch {session(false); return;}
      pending=true;
      el("reservation-status").textContent="화면은 잠겼습니다. 서버 로그아웃 확인 중…";
      try {
        await auth.run(state.token,()=>api("POST",{action:"logout"},"/api/reservations",true),true);
        if (current(state)) el("reservation-status").textContent="로그아웃했습니다.";
      } catch {
        if (current(state)) el("reservation-status").textContent="화면은 잠겼습니다. 서버 로그아웃은 확인하지 못했습니다. 다시 로그아웃하세요.";
      } finally {if (current(state)) pending=false;}
    };
    window.addEventListener("device-unlocked",event=>{
      if (!auth.accepts(event)) return;
      blocked=false;
      if (!pending) refresh();
    });
    function lock() {
      ++epoch; ++generation; blocked=true; pending=false;
      session(false);
      el("reservation-login").querySelector("button").disabled=false;
      el("reservation-status").textContent="화면이 잠겼습니다. PIN으로 다시 로그인하세요. 이미 시작한 요청은 자동 취소·재전송하지 않습니다.";
    }
    window.addEventListener("unified-locked",lock);
    window.addEventListener("pin-rotated",()=>{lock();el("reservation-status").textContent="새 PIN으로 로그인하세요.";});
    el("reservation-refresh").onclick = () => refresh();
    window.setInterval(() => {
      if (signed && !pending && !document.hidden && location.hash==="#orders") refresh();
    },15000);
    window.addEventListener("pageshow",()=>{if (!pending && !blocked) refresh();});
    document.addEventListener("visibilitychange",()=>{if (!pending && !document.hidden && signed) refresh();});
    return {signedIn:()=>signed, canSchedulePaper:()=>signed && scheduledPaperAvailable, save:(id,version,details,approvePaper=false)=>mutate(version?"PATCH":"POST",{id,version,details,...(approvePaper?{approvePaper:true}:{})})};
  }
};
