// Transport only: callers must verify every successful signed receipt.
const LicenseAPI = (() => {
  const BASE = 'https://license.inamora.ru/api/';
  const PRODUCT = 'planner-energy';
  async function request(action, code, deviceId, oldDeviceId) {
    if (!['activate','refresh','rebind'].includes(action)) throw new Error('invalid_action');
    code = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{12,80}$/.test(code) || !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId)) return {ok:false,kind:'input'};
    if (action === 'rebind' && !/^[A-Za-z0-9_-]{16,128}$/.test(oldDeviceId || '')) return {ok:false,kind:'input'};
    const body = {code,product:PRODUCT,device_id:deviceId};
    if (action === 'rebind') body.old_device_id = oldDeviceId;
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),12000);
    try {
      const response = await fetch(BASE+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
      if (response.status === 429) return {ok:false,kind:'rate_limit',retryAfter:response.headers.get('Retry-After')};
      if (response.status >= 500) return {ok:false,kind:'unavailable'};
      let data;
      try { data = await response.json(); } catch { return {ok:false,kind:'protocol'}; }
      if (response.status === 403) return {ok:false,kind:'denied',reason:typeof data?.error==='string'?data.error:'denied'};
      if (response.status === 409) return {ok:false,kind:'conflict',reason:data?.error,nextRebindAt:data?.next_rebind_at};
      if (!response.ok || typeof data?.receipt !== 'string') return {ok:false,kind:'protocol'};
      try {
        const verified = await LicenseReceipt.verify(data.receipt,{product:PRODUCT,deviceId});
        return {ok:true,receipt:data.receipt,...verified};
      } catch { return {ok:false,kind:'verification'}; }
    } catch { return {ok:false,kind:'network'}; }
    finally { clearTimeout(timer); }
  }
  return Object.freeze({activate:(code,id)=>request('activate',code,id),refresh:(code,id)=>request('refresh',code,id),rebind:(code,id,oldId)=>request('rebind',code,id,oldId)});
})();
