// Staging namespace; never store diary records or secrets in exported receipts.
const LicenseSession = (() => {
  const KEY = 'planner_test_license_session_v1';
  const DEVICE = 'planner_test_license_device_v1';
  const CLOCK = 'planner_test_license_clock_v1';
  let queue = Promise.resolve();
  let lastAttempt=0;
  let state = {mode:'locked'};
  function serial(fn) {
    const next = queue.then(fn,fn);
    queue = next.catch(()=>{});
    return next;
  }
  function deviceId() {
    let id = localStorage.getItem(DEVICE);
    if (!id || !/^[a-f0-9]{64}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      localStorage.setItem(DEVICE,id);
    }
    return id;
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)||'null'); } catch { return null; }
  }
  function save(s) { localStorage.setItem(KEY,JSON.stringify(s)); }
  function now() {
    const wall = Math.floor(Date.now()/1000);
    const previous = Number(localStorage.getItem(CLOCK)||0);
    const high = Number.isSafeInteger(previous) && previous>0 ? previous : 0;
    const rollback = wall+300<high;
    const effective = Math.max(wall,high);
    localStorage.setItem(CLOCK,String(effective));
    return {effective,rollback};
  }
  function publish(mode, payload, reason) {
    state = Object.freeze({mode,licenseId:payload?.license_id||null,expiresAt:payload?.access_expires_at??null,offlineUntil:payload?.offline_until??null,reason:reason||null});
    return state;
  }
  async function inspect(s) {
    if (!s?.receipt) return publish('locked',null,'no_session');
    const clock = now();
    try {
      const v = await LicenseReceipt.verify(s.receipt,{product:'planner-energy',deviceId:deviceId(),now:clock.effective});
      return publish(s.denied||clock.rollback?'read_export':v.mode,v.payload,s.denied|| (clock.rollback?'clock_rollback':null));
    } catch { return publish('locked',null,'verification'); }
  }
  async function accept(result,code,expectedId) {
    if (!result.ok) return result;
    if (expectedId && result.payload.license_id!==expectedId) return {ok:false,kind:'verification'};
    const clock = now();
    const s = {code,receipt:result.receipt,lastCheck:clock.effective,denied:null};
    save(s);
    await inspect(s);
    return {...result,state};
  }
  function activate(code) {
    return serial(async()=>{
      code=String(code||'').trim().toUpperCase();
      const result=await LicenseAPI.activate(code,deviceId());
      if(result.ok) return accept(result,code);
      const saved=load();
      if(saved?.loggedOut && saved.code===code && saved.receipt){
        const previous=await inspect(saved);
        if(previous.licenseId){
          saved.loggedOut=false;
          saved.denied=result.reason||'local_read_only';
          save(saved);
          await inspect(saved);
          return {ok:true,state};
        }
      }
      return result;
    });
  }
  function rebind(code,oldId) {
    return serial(async()=>{
      code=String(code||'').trim().toUpperCase();
      oldId=String(oldId||'').trim();
      if(oldId===deviceId()) return {ok:false,kind:'input'};
      return accept(await LicenseAPI.rebind(code,deviceId(),oldId),code);
    });
  }
  function restore({force=false,report=false}={}) {
    return serial(async()=>{
      const s=load();
      if(s?.loggedOut) { publish('locked',null,'logout'); return report?{state,kind:'no_session'}:state; }
      await inspect(s);
      if (!s?.code || !state.licenseId) return report?{state,kind:'no_session'}:state;
      const clock=now();
      if (!force && !report && !clock.rollback && !s.denied && state.mode==='full' && clock.effective-Number(s.lastCheck||0)<86400) return state;
      if(!force && !report && Date.now()-lastAttempt<300000) return state;
      lastAttempt=Date.now();
      const result=await LicenseAPI.refresh(s.code,deviceId());
      let kind=result.ok?'confirmed':result.kind;
      if (result.ok) {
        const accepted=await accept(result,s.code,state.licenseId);
        if (!accepted.ok) { kind='verification'; s.denied='verification';save(s);await inspect(s); }
      } else if (['denied','verification','protocol','conflict'].includes(result.kind)) {
        s.denied=result.reason||result.kind;save(s);await inspect(s);
      }
      return report?{state,kind}:state;
    });
  }
  function logout() { return serial(async()=>{const s=load();if(s?.receipt){s.loggedOut=true;save(s);}return publish('locked',null,'logout');}); }
  return Object.freeze({activate,rebind,restore,logout,deviceId,current:()=>state,canWrite:()=>{const t=now();return state.mode==='full'&&!load()?.denied&&!load()?.loggedOut&&!t.rollback&&t.effective<state.offlineUntil&&(state.expiresAt===null||t.effective<state.expiresAt);}});
})();
