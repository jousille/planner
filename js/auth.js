const Auth = (() => {
  function currentToken() {
    const s=LicenseSession.current();
    return s.licenseId ? 'license-'+s.licenseId : null;
  }
  async function login(code) {
    const r=await LicenseSession.activate(code);
    return r.ok && currentToken() ? {ok:true} : {ok:false,reason:r.reason||r.kind||'verification'};
  }
  async function verify() { await LicenseSession.restore(); return LicenseSession.current().mode; }
  return {currentToken,login,verify,logout:()=>LicenseSession.logout(),isLoggedIn:()=>Boolean(currentToken()),getDeviceId:()=>LicenseSession.deviceId()};
})();
