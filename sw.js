// Isolate caches by deployment scope, including multiple apps on one origin.
const CACHE_PREFIX = 'inamora-planner:' + self.registration.scope + ':';
const CACHE = CACHE_PREFIX + 'v29-desktop-spacing';
const ASSETS = ['./','./index.html','./manifest.json','./css/style.css','./js/db.js','./js/auth.js','./js/day.js','./js/habits.js','./js/week.js','./js/insights.js','./js/month.js','./js/profile.js','./js/license-receipt.js','./js/license-api.js','./js/license-session.js','./js/app.js','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET' && e.request.url.startsWith(self.registration.scope)){
    e.respondWith(caches.open(CACHE).then(c=>c.match(e.request).then(cached=>cached || fetch(e.request))));
  }
});