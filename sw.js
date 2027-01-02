/* ══════════════════════════════════════════════════════════════
   sw.js — 홈 화면 앱(오프라인) 지원
   · 화면·자료는 네트워크를 먼저 보고, 끊겼을 때만 저장해 둔 것을 쓴다.
   · 새 버전을 올리면 VERSION 을 올려 주세요.
   ══════════════════════════════════════════════════════════════ */
const VERSION = 'class-diary-v1.8.11';
/* v1.6.5 — activate 캐시 정리는 자기 접두사(class-diary-)만. 같은 도메인 다른 앱 캐시를 지우지 않는다 */
/* v1.7.0 — 글꼴: 마포한아름(MapoPeacefullA) jsDelivr CDN + 같은 폴더 사본. 한 번 받아 두고 오프라인에서도 쓴다 */
const FONT_URL = 'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2001@1.1/MapoPeacefullA.woff';
const ASSETS = [
  './', './index.html', './styles.css', './styles-v14.css', './styles-v142.css',
  './styles-v144.css', './styles-v144-themes.css', './styles-v15.css', './styles-v152.css', './styles-v153.css', './styles-v154.css', './styles-v155.css', './styles-v156.css', './styles-v160.css', './styles-v161.css', './styles-v164.css',
  './styles-v170.css', './styles-v170-phone.css', './styles-v171.css', './styles-v171-phone.css', './styles-v172.css', './styles-v172-phone.css', './styles-v173-phone.css', './styles-v174.css', './styles-v174-phone.css', './styles-v175.css', './styles-v175-phone.css', './styles-v176.css', './styles-v176-phone.css', './styles-v177.css', './styles-v177-phone.css', './styles-v178.css', './styles-v179.css', './styles-v179-phone.css', './styles-v180.css', './styles-v180-phone.css', './styles-v181.css', './styles-v181-phone.css', './styles-v182.css', './styles-v182-phone.css', './styles-v183.css', './styles-v183-phone.css', './styles-v184.css', './styles-v184-phone.css', './styles-v185.css', './styles-v185-phone.css', './styles-v186.css', './styles-v186-phone.css', './styles-v187.css', './styles-v187-phone.css', './styles-v188.css', './styles-v188-phone.css', './styles-v189.css', './styles-v189-phone.css', './styles-v1810.css', './styles-v1810-phone.css', './styles-v1811.css', './styles-v1811-phone.css', './manifest.json',
  './js/app.js', './js/store.js', './js/db.js', './js/ui.js', './js/util.js',
  './js/pen.js', './js/gdrive.js', './js/gcal.js', './js/gcal-sample.js', './js/seed.js', './js/runtime.js',
  './js/air.js', './js/meal.js', './js/theme.js', './js/layout.js',
  './js/notice.js', './js/notice-ui.js', './js/phone.js', './js/info-reorder.js', './js/sheet-reader.js', './js/eval-plan.js', './js/textfit.js', './js/room-pop.js', './js/gemini.js', './js/behavior.js', './js/vendor/xlsx.full.min.js',
  './js/views/today.js', './js/views/weekmonth.js', './js/views/attendance.js',
  './js/views/students.js', './js/views/counsel.js', './js/views/work.js', './js/views/memo.js', './js/views/checklist.js',
  './js/views/evaluation.js', './js/views/leave.js',
  './js/views/settings.js', './js/views/info.js', './js/views/meal.js',
  './js/views/bundle.js', './js/views/seating.js', './js/views/seatroom.js', './js/views/mooutline.js', './js/yearbook.js',
  './assets/fonts/MapoPeacefullA.woff',
  './icons/favicon-32.png?v=170', './icons/favicon-48.png?v=170', './icons/icon-192.png?v=170', './icons/icon-512.png?v=170', './icons/apple-touch-icon.png?v=170',
  './icons/favicon.svg', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS).catch(() => { })).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('class-diary-') && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.url === FONT_URL) {                   // v1.7.0 — 글꼴은 받아 둔 것을 먼저 쓴다 (오프라인 대비)
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) c.put(req, fresh.clone()).catch(() => { });
        return fresh;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }
  if (url.origin !== location.origin) return;   // 백업 서버·구글 캘린더·날씨 중계는 그대로
  e.respondWith((async () => {
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) {
        const c = await caches.open(VERSION);
        c.put(req, fresh.clone()).catch(() => { });
      }
      return fresh;
    } catch (err) {
      const hit = await caches.match(req);
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
