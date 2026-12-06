// Verify the encoded receipt body, never the unsigned API payload.
const LicenseReceipt = (() => {
  const PUBLIC_KEY = 'XC0RyeNN9PFZ16GffDD9/vPLy6AU6DRM7ttwm/cwHJE=';
  const encoder = new TextEncoder();
  function decode(s) {
    if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) throw new Error('invalid_encoding');
    return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
  }
  async function verify(receipt, {product, deviceId, now = Math.floor(Date.now()/1000)} = {}) {
    if (typeof receipt !== 'string' || receipt.length > 8192 || typeof product !== 'string' || typeof deviceId !== 'string' || !deviceId || !Number.isSafeInteger(now)) throw new Error('invalid_receipt');
    const parts = receipt.split('.');
    if (parts.length !== 2) throw new Error('invalid_receipt');
    const [body, signature] = parts;
    const sig = decode(signature);
    if (sig.length !== 64) throw new Error('invalid_signature');
    const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(PUBLIC_KEY), c => c.charCodeAt(0)), {name:'Ed25519'}, false, ['verify']);
    if (!await crypto.subtle.verify('Ed25519', key, sig, encoder.encode(body))) throw new Error('invalid_signature');
    const p = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(body)));
    const digest = await crypto.subtle.digest('SHA-256',encoder.encode(deviceId));
    const device = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('');
    if (!p || p.ver !== 2 || p.kid !== 'v1' || p.product !== product || p.device !== device || p.status !== 'active' || !Number.isSafeInteger(p.license_id) || p.license_id < 1) throw new Error('invalid_claims');
    if (!Number.isSafeInteger(p.issued_at) || !Number.isSafeInteger(p.offline_until) || p.issued_at > now + 300 || p.offline_until < p.issued_at || p.offline_until > p.issued_at + 30*86400) throw new Error('invalid_time');
    if (p.access_expires_at !== null && (!Number.isSafeInteger(p.access_expires_at) || p.offline_until > p.access_expires_at)) throw new Error('invalid_expiry');
    const mode = (p.access_expires_at !== null && now >= p.access_expires_at) || now >= p.offline_until ? 'read_export' : 'full';
    return {payload:Object.freeze(p),mode};
  }
  return Object.freeze({verify});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LicenseReceipt;
