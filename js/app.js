// ── app.js — главный оркестратор ─────────────────────────────

const App = (() => {

  const SCREENS = ['day', 'habits', 'week', 'month', 'profile'];

  let currentScreen = 'day';

  let started=false;
  async function init() {
    DB.setWritePolicy(()=>LicenseSession.canWrite());
    const app=document.getElementById('app');
    new MutationObserver(()=>{if(started)syncEditControls();}).observe(app,{childList:true,subtree:true});
    for(const type of ['click','keydown','beforeinput','input','change','blur']) document.addEventListener(type,e=>{
      if(!started||LicenseSession.canWrite())return;
      const target=e.target;
      if(target instanceof Element && (target.closest(editSelector)||target.closest('.modal-bg.open .modal-btn,.modal-bg.open .library-list button'))){
        if(type==='keydown' && ['Tab','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
        if(type==='keydown' && (e.ctrlKey||e.metaKey) && ['a','c'].includes(e.key.toLowerCase()))return;
        e.preventDefault();e.stopImmediatePropagation();
      }
    },true);
    await Auth.verify();
    if (Auth.isLoggedIn()) startApp(Auth.currentToken());
    else showAuth();
    async function check() {
      if (!started || document.hidden) return;
      await Auth.verify();
      if (!Auth.isLoggedIn()) { showAuth(); return; }
      updateAccess();
    }
    document.addEventListener('visibilitychange',check);
    window.addEventListener('online',check);
    setInterval(check,60000);
  }
  const editSelector = '#add-task-btn,#task-library,.task-delete-btn,.task-sphere-select,.picker-opt,.task-name,.score-chip,.hab-check,[onclick*="HabitsScreen.toggleDot"],.dot,.add-habit-btn,.habit-del-btn,.ref-input,[data-setting],#settings-start,#start-new-month-btn,#import-btn,#import-file,.ac-delete';
  function syncEditControls() {
    const readOnly=!LicenseSession.canWrite();
    document.querySelectorAll('#app '+editSelector.split(',').join(',#app ')).forEach(el=>{
      if (readOnly) {
        if (el.matches('textarea,input:not([type=checkbox]):not([type=file])')) {
          if (!el.readOnly) {el.readOnly=true;el.dataset.licenseReadonly='1';}
        } else if ('disabled' in el) {
          if (!el.disabled) {el.disabled=true;el.dataset.licenseDisabled='1';}
        } else {
          if(el.isContentEditable){el.contentEditable='false';el.dataset.licenseEditable='1';}
          el.setAttribute('aria-disabled','true');el.dataset.licenseBlocked='1';el.style.cursor='default';
        }
      } else {
        if(el.dataset.licenseReadonly){el.readOnly=false;delete el.dataset.licenseReadonly;}
        if(el.dataset.licenseDisabled){el.disabled=false;delete el.dataset.licenseDisabled;}
        if(el.dataset.licenseEditable){el.contentEditable='true';delete el.dataset.licenseEditable;}
        if(el.dataset.licenseBlocked){el.removeAttribute('aria-disabled');delete el.dataset.licenseBlocked;el.style.removeProperty('cursor');}
      }
    });
  }
  function updateAccess() {
    const readOnly=!LicenseSession.canWrite();
    document.getElementById('app').dataset.readOnly=String(readOnly);
    let banner=document.getElementById('license-status-banner');
    if (!banner) {
      banner=document.createElement('div');
      banner.id='license-status-banner';
      banner.setAttribute('role','status');
      banner.style.cssText='padding:8px;text-align:center;background:#EDD8D8;color:#3D2E2E;font-size:12px';
      document.getElementById('app').prepend(banner);
    }
    banner.hidden=!readOnly;
    if(readOnly) document.querySelectorAll('.modal-bg.open').forEach(el=>el.remove());
    syncEditControls();
    banner.textContent='Режим чтения. Записи доступны для просмотра и экспорта.';
  }

  function showAuth(errorMsg) {
    started=false;
    document.getElementById('screen-auth').classList.add('active');
    document.getElementById('app').classList.remove('active');
    bindAuthEvents();

    if (errorMsg) {
      const errEl = document.getElementById('token-error');
      if (errEl) errEl.textContent = errorMsg;
    }
  }

  function startApp(token) {
    DB.init(token);

    // Если дата начала не задана — ставим сегодня
    const meta = DB.getMeta();
    if (!meta.startDate && LicenseSession.canWrite()) {
      const today = DB.localDate();
      DB.setMeta({ startDate: today });
    }

    document.getElementById('screen-auth').classList.remove('active');
    document.getElementById('app').classList.add('active');

    started=true;
    updateAccess();
    bindNavEvents();
    DayScreen.initToday();
    HabitsScreen.init();
    navigateTo(DB.settings().start);

    // Автоэкспорт — раз в 7 дней
    setTimeout(() => {
      if (DB.checkAutoExport()) showExportBanner();
    }, 2000);
  }

  function bindAuthEvents() {
    const input  = document.getElementById('token-input');
    const btn    = document.getElementById('token-submit');
    const errEl  = document.getElementById('token-error');

    async function tryLogin() {
      const val = input.value.trim();
      if (btn.disabled) return;
      if (!val) { errEl.textContent='Введите код доступа'; return; }

      btn.disabled = true;
      const origText = btn.textContent;
      btn.textContent = 'Проверяем...';

      let result;
      try { result=await Auth.login(val); } catch { result={ok:false,reason:'network'}; }

      if (result.ok) {
        errEl.textContent = '';
        input.value='';
        btn.disabled=false;
        btn.textContent=origText;
        startApp(Auth.currentToken());
      } else {
        const messages = {
          input: 'Проверьте формат кода лицензии.',
          invalid_license: 'Неверный код лицензии или лицензия не подходит для этого приложения.',
          not_found: 'Неверный код лицензии.',
          license_expired: 'Срок действия лицензии истёк. Продлите лицензию.',
          expired: 'Срок действия лицензии истёк. Продлите лицензию.',
          license_disabled: 'Лицензия неактивна. Обратитесь в поддержку.',
          device_limit: 'Достигнут лимит устройств. Эта лицензия уже активирована на другом устройстве. Для смены устройства воспользуйтесь переносом лицензии.',
          device_unlinked: 'Это устройство больше не привязано к лицензии. Воспользуйтесь переносом лицензии или обратитесь в поддержку.',
          device_not_active: 'Это устройство не активировано.',
          rate_limit: 'Слишком много попыток. Попробуйте позже.',
          network: 'Нет связи с сервером. Проверьте интернет.',
          unavailable: 'Сервер временно недоступен. Попробуйте позже.',
          verification: 'Не удалось подтвердить подлинность лицензии. Обновите приложение или обратитесь в поддержку.',
          protocol: 'Не удалось обработать ответ сервера. Попробуйте позже.',
          origin_not_allowed: 'Активация с этого адреса недоступна. Откройте официальный сайт приложения.'
        };
        const msg = Object.prototype.hasOwnProperty.call(messages, result.reason)
          ? messages[result.reason] : 'Не удалось войти. Попробуйте снова или обратитесь в поддержку.';

        errEl.textContent = msg;
        input.style.borderColor = 'var(--neg-10-tx)';
        setTimeout(() => { input.style.borderColor = ''; }, 1500);
        btn.disabled = false;
        btn.textContent = origText;
      }
    }

    const transfer=document.getElementById('rebind-submit');
    transfer.onclick=async()=>{
      if(btn.disabled||transfer.disabled)return;
      const code=input.value.trim(),old=document.getElementById('old-device-id').value.trim(),status=document.getElementById('rebind-status');
      if(!code||!old){status.textContent='Введите код лицензии и идентификатор прежнего устройства';return;}
      if(!confirm('Перенести лицензию? Прежнее устройство потеряет полный доступ после проверки. Записи не переносятся автоматически.'))return;
      transfer.disabled=btn.disabled=true;
      try{
        const r=await LicenseSession.rebind(code,old);
        if(r.ok&&Auth.currentToken()){input.value='';document.getElementById('old-device-id').value='';status.textContent='';startApp(Auth.currentToken());}
        else status.textContent=r.kind==='conflict'?'Перенос пока недоступен. Повторная перепривязка возможна через 14 дней.':r.kind==='network'?'Нет связи с сервером.':r.kind==='rate_limit'?'Слишком много запросов. Попробуйте позже.':'Не удалось перенести лицензию. Проверьте данные или обратитесь в поддержку.';
      }catch{status.textContent='Не удалось выполнить перенос.';}finally{transfer.disabled=btn.disabled=false;}
    };
    btn.onclick=tryLogin;
    input.onkeydown=e=>{if(e.key==='Enter')tryLogin();};
    input.oninput=()=>{errEl.textContent='';};
  }

  function bindNavEvents() {
    document.querySelectorAll('#bottom-nav .nav-item').forEach(btn => {
      btn.onclick=()=>navigateTo(btn.dataset.screen);
    });
  }

  function refreshNav(){const s=DB.settings();document.querySelectorAll('#bottom-nav .nav-item').forEach(b=>{b.hidden=(b.dataset.screen==='day'&&!s.tasks)||(b.dataset.screen==='habits'&&!s.habits);});document.getElementById('app').dataset.energy=s.energy?'on':'off';document.getElementById('app').dataset.spheres=s.spheres?'on':'off';}
  function navigateTo(screen) {
    updateAccess();refreshNav();const s=DB.settings();if(screen==='day'&&!s.tasks||screen==='habits'&&!s.habits)screen=s.tasks?'day':s.habits?'habits':'profile';
    if (!SCREENS.includes(screen)) return;
    currentScreen = screen;

    // Скрыть все экраны приложения
    document.querySelectorAll('.app-screen').forEach(s => s.classList.remove('active'));

    // Показать нужный
    document.getElementById(`screen-${screen}`).classList.add('active');

    // Обновить нав
    document.querySelectorAll('#bottom-nav .nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.screen === screen);
    });

    // Отрендерить экран
    switch (screen) {
      case 'day':     DayScreen.render();     break;
      case 'habits':  HabitsScreen.render();  break;
      case 'week':    WeekScreen.render();    break;
      case 'month':   MonthScreen.render();   break;
      case 'profile': ProfileScreen.render(); break;
    }

    syncEditControls();
    // Скролл наверх
    document.getElementById(`screen-${screen}`).scrollTop = 0;
  }

  function showExportBanner() {
    const banner = document.createElement('div');
    banner.id = 'export-banner';
    banner.style.cssText = [
      'position:fixed', 'bottom:72px', 'left:0', 'right:0',
      'margin:0 16px', 'z-index:200', 'background:var(--dark)',
      'border-radius:12px', 'padding:12px 16px',
      'display:flex', 'align-items:center', 'gap:12px',
      'box-shadow:0 4px 20px rgba(0,0,0,.3)'
    ].join(';');
    banner.innerHTML = `
      <div style="flex:1">
        <div style="font-size:13px;color:var(--lighter);font-weight:500;margin-bottom:2px">Сохраните резервную копию</div>
        <div style="font-size:11px;color:var(--acc-lt)">Прошло 7 дней − скачайте копию данных</div>
      </div>
      <button id="export-banner-yes" style="background:var(--accent);color:var(--dark);border:none;border-radius:8px;padding:8px 14px;font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap">Сохранить</button>
      <button id="export-banner-no" style="background:transparent;color:var(--acc-lt);border:none;padding:8px;cursor:pointer;font-size:20px;line-height:1">×</button>
    `;
    document.body.appendChild(banner);

    document.getElementById('export-banner-yes').addEventListener('click', () => {
      const json = DB.exportAllData();
      const blob = new Blob([json], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const date = DB.localDate();
      const a    = document.createElement('a');
      a.href = url;
      a.download = `planer-backup-${date}.json`;
      a.click();
      URL.revokeObjectURL(url);
      DB.markExported();
      banner.remove();
    });

    document.getElementById('export-banner-no').addEventListener('click', () => banner.remove());

    // Автоскрытие через 15 секунд
    setTimeout(() => { if (banner.parentNode) banner.remove(); }, 15000);
  }

  return { init, showAuth, navigateTo, refreshNav, updateAccess };

})();

// Старт
document.addEventListener('DOMContentLoaded', () => App.init());
