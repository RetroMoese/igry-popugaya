/* sw.js — Игры Попугая: офлайн-кэш (cache-first).
   ПРАВИЛО РЕЛИЗА: при любом изменении js/css/html/иконок — поднять VERSION,
   иначе клиенты останутся на старом кэше. Список PRECACHE обязан совпадать
   с фактическими подключениями в index.html (см. tools/split.sh). */
var VERSION = 'kesha-v2.0.0';
var CORE = VERSION + '-core';
var RUNTIME = VERSION + '-runtime';

/* Ядро: пре-кэш при установке */
var PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  /* css */
  './css/base.css', './css/background.css', './css/hub.css', './css/games.css',
  './css/cabinet.css', './css/overlays.css', './css/toast.css', './css/profile.css', './css/zones.css', './css/responsive.css',
  './css/a11y.css', './css/print.css',
  /* js */
  './js/adapters.js', './js/utils.js', './js/core.js', './js/store.js',
  './js/audio-fx.js', './js/kesha-voice.js', './js/music.js', './js/recorder.js', './js/mic.js', './js/achievements.js',
  './js/ui/toast.js', './js/ui/mascot.js', './js/ui/hub.js', './js/ui/screens.js',
  './js/games/ship.js', './js/games/balloon.js', './js/games/odd.js',
  './js/games/rhythm.js', './js/games/hard.js', './js/games/syll.js',
  './js/games/math.js', './js/games/scales.js', './js/games/maze.js', './js/games/logic.js', './js/games/paint.js', './js/games/wordbuilder.js', './js/games/registry.js',
  './js/ui/cabinet.js', './js/ui/streak.js', './js/ui/profile.js', './js/wiring.js', './js/boot.js',
  /* иконки */
  './assets/icons/icon.svg', './assets/icons/icon-192.png',
  './assets/icons/icon-512.png', './assets/icons/icon-maskable-512.png'
];

/* Шрифты Google Fonts и озвучки Кеши кэшируются по требованию (runtime),
   не пре-кэшем — они большие и не нужны для первого запуска. */
var RUNTIME_HOSTS = [/fonts\.googleapis\.com/, /fonts\.gstatic\.com/];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CORE)
      .then(function (c) {
        return c.addAll(PRECACHE.map(function (u) { return new Request(u, { cache: 'reload' }); }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          if (k !== CORE && k !== RUNTIME) return caches.delete(k);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (e) { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  var sameOrigin = url.origin === location.origin;
  if (!sameOrigin && !RUNTIME_HOSTS.some(function (re) { return re.test(url.host); })) return;

  /* Навигация: офлайн отдаём закэшированную оболочку */
  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match('./index.html').then(function (hit) { return hit || fetch(req); })
    );
    return;
  }

  /* Ассеты: cache-first, промах -> сеть -> кладём в кэш */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(sameOrigin ? CORE : RUNTIME).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
