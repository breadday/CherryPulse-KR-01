"use strict";
(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CherryPulseCloud = api;
})(globalThis, () => {
  class CloudError extends Error { constructor(code) { super(code); this.code = code; } }
  function createClient(fetcher, uuid, backup, unified=false) {
    const coordinator=typeof window!=="undefined" ? window.CherryAuth : null;
    let sessionEpoch=null;
    let session = null, revision = null, pending = null;
    async function request(url, options = {}, cookieWrite=false) {
      const token=unified && coordinator ? coordinator.token() : null;
      let response, body;
      try {
        response = await fetcher(url, {...options, cache: "no-store", credentials: unified ? "same-origin" : "omit", signal: cookieWrite ? undefined : AbortSignal.timeout(12000), redirect: "error"});
        body = response.status === 204 ? {} : await response.json();
      } catch { throw new CloudError("NETWORK_ERROR"); }
      if (unified && !cookieWrite && !coordinator.current(token)) throw new CloudError("STALE_AUTH");
      if (!response.ok) {
        if (response.status === 401) { session = null; revision = null; pending = null; }
        throw new CloudError(body?.error?.code || `HTTP_${response.status}`);
      }
      return body;
    }
    async function auth(pin) {
      if (unified) {
        if (!coordinator) throw new CloudError("AUTH_COORDINATION_UNAVAILABLE");
        const token=coordinator.begin(); session=null; revision=null; pending=null;
        const data=await coordinator.run(token,()=>request("/api/device-pin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"unlock",pin})},true));
        if (!coordinator.current(token)) throw new CloudError("STALE_AUTH");
        sessionEpoch=token; session={}; coordinator.publish(data.ticket,token);
        return {signedIn:true};
      }
      session = null; revision = null; pending = null;
      const body = await request("/api/pin-login", {
        method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({pin}),
      });
      if (!/^[a-f0-9]{64}$/.test(body.sessionToken)) throw new CloudError("INVALID_RESPONSE");
      session = {token: body.sessionToken};
      return {signedIn: true};
    }
    function headers() {
      if (unified && coordinator && !coordinator.current(sessionEpoch)) {session=null; revision=null; pending=null;}
      if (!session) throw new CloudError("UNAUTHENTICATED");
      if(unified) return {"Content-Type":"application/json"};
      return {Authorization: `Bearer ${session.token}`, "Content-Type": "application/json"};
    }
    async function read() {
      const body = await request(unified ? "/api/reservations?view=board" : "/api/board", {headers: headers()});
      if (!Number.isInteger(body.revision) || body.revision < 0 || (body.revision > 0 && !body.snapshot) ||
          (body.revision === 0 && body.snapshot !== null)) throw new CloudError("INVALID_RESPONSE");
      if (body.snapshot) backup.parseBoardBackup(JSON.stringify(body.snapshot));
      return body;
    }
    async function inspect() {
      const body = await read();
      // Existing remote data must be explicitly loaded before overwriting it.
      if (body.revision === 0) revision = 0;
      return body;
    }
    async function load() {
      if (pending) throw new CloudError("SAVE_UNCONFIRMED");
      return read();
    }
    function acceptLoaded(value) { revision = value.revision; }
    async function save(state, retry = false) {
      if (retry && !pending) throw new CloudError("NO_PENDING_SAVE");
      const snapshot = retry && pending ? pending.snapshot : JSON.parse(backup.serializeBoardBackup(state));
      if (revision === null) throw new CloudError("LOAD_REQUIRED");
      if (pending && JSON.stringify(pending.snapshot) !== JSON.stringify(snapshot)) throw new CloudError("SAVE_UNCONFIRMED");
      if (!pending) pending = {snapshot, expectedRevision: revision, requestKey: uuid()};
      let body;
      try { body = await request(unified ? "/api/reservations?view=board" : "/api/board", {method: "PUT", headers: headers(), body: JSON.stringify(pending)}); }
      catch (e) {
        if (["VERSION_CONFLICT", "VALIDATION_FAILED", "IDEMPOTENCY_MISMATCH"].includes(e.code)) { pending = null; revision = null; }
        throw e;
      }
      if (!Number.isInteger(body.revision) || body.revision !== pending.expectedRevision + 1) throw new CloudError("INVALID_RESPONSE");
      revision = body.revision; pending = null;
      return body;
    }
    async function logout() {
      const old = session;
      session = null; revision = null; pending = null;
      if (unified && old) {
        const token=coordinator.begin();
        await coordinator.run(token,()=>request("/api/reservations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"logout"})},true),true);
        return;
      }
      if (old) await request("/api/pin-logout", {
        method: "POST", headers: {Authorization: `Bearer ${old.token}`},
      });
    }
    return {resume:async()=>{if(!unified)return; if(!coordinator)throw new CloudError("AUTH_COORDINATION_UNAVAILABLE"); if(!coordinator.canResume()) {session=null;throw new CloudError("UNAUTHENTICATED");} sessionEpoch=coordinator.token(); session={};try {return await inspect();} catch(e){session=null;throw e;}}, auth, inspect, load, acceptLoaded, save, retry: () => save(null, true), logout, signedIn: () => !!session && (!unified || coordinator.current(sessionEpoch))};
  }
  return {CloudError, createClient};
});
