/* Service worker: барномаро баъд аз боргирии аввал бе интернет ҳам мекушояд.
   Version-ро ҳангоми нав кардани файлҳо тағйир диҳед, то кэши кӯҳна тоза шавад. */
const VERSION = 'studio-rasm-v1328';
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

/* Safari ҷавоби «redirected»-ро аз service worker рад мекунад (Response served by service worker has redirections).
   Бинобар ин ҳамеша нусхаи тозаи бе redirect медиҳем. */
const clean = async (r) => {
  if (!r || !r.redirected) return r;
  const b = await r.blob();
  return new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers });
};

self.addEventListener('install', (e) => {
  /* Навсозӣ танҳо бо тугмаи «Нав кардан»: агар кэш аллакай ҳаст, файлҳои кӯҳна тағйир намеёбанд. */
  e.waitUntil(
    caches.keys().then((ks) => (ks.length ? null : caches.open(VERSION)
      .then((c) => Promise.all(ASSETS.map((a) =>
        fetch(a, { cache: 'reload' }).then(clean).then((r) => (r && r.ok ? c.put(a, r) : null)).catch(() => {})
      ).concat([
        /* PDF китобхона: пешакӣ нигоҳ медорем, то содироти PDF бе интернет ҳам кор кунад */
        fetch('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', { mode: 'no-cors' }).then((r) => (r ? c.put('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', r) : null)).catch(() => {})
      ]))))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    self.clients.claim()
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((cs) => cs.forEach((c) => c.postMessage({ v: VERSION })))
  );
});

/* Аввал кэш (кушодан фавран, ҳатто бо интернети суст), дар паси парда нусхаи нав мегирад.
   Агар кэш набошад, аз шабака (бо мӯҳлат). Версияи нав бо овардани баннер тавсия мешавад. */
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  /* Санҷиши версия (?_=) ҳамеша аз шабака, на аз кэш */
  if (/[?&]_=/.test(req.url)) return;
  /* API (мубодила, push) ҳеҷ гоҳ аз кэш нест: ҳар пайванд ва паёми нав аз сервер меояд */
  if (new URL(req.url).pathname.indexOf('/api/') === 0) return;
  const same = new URL(req.url).origin === location.origin;
  const store = async (res) => {
    if (res && (res.ok || res.type === 'opaque')) {
      const copy = await clean(res.clone());
      caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  };
  const net = () => fetch(req).then(store);
  const getCached = async () => {
    let m = await caches.match(req, { ignoreSearch: true });
    if (!m && req.mode === 'navigate') m = (await caches.match('index.html')) || (await caches.match('./'));
    return m;
  };
  e.respondWith((async () => {
    const m = await getCached();
    if (m) {
      return clean(m);
    }
    const tmo = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), same ? 15000 : 6000));
    try {
      const res = await Promise.race([net(), tmo]);
      return res.redirected ? clean(res) : res;
    } catch (x) { return Response.error(); }
  })());
});

/* Push-огоҳиномаҳо: сервер push-и холӣ мефиристад, матнро аз /api/push мегирем */
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let d = null;
    try { d = e.data ? e.data.json() : null; } catch (x) { try { d = { body: e.data.text() }; } catch (y) {} }
    if (!d) { try { const r = await fetch('/api/push', { cache: 'no-store' }); if (r.ok) d = await r.json(); } catch (x) {} }
    d = d || {};
    await self.registration.showNotification(d.title || 'ORYO', {
      body: d.body || 'Паёми нав',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: d.tag || 'oryo-push',
      data: { url: d.url || './' }
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) { return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
