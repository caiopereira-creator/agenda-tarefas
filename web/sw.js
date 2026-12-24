/* Faz o webapp abrir sem internet e cuida dos botões da notificação. */
const COPIA = 'minhas-tarefas-2';
const ARQUIVOS = ['./', 'estilo.css', 'config.js', 'regras.js', 'dados.js', 'app.js',
  'manifest.webmanifest', 'icones/icone.svg', 'icones/icone-192.png', 'icones/aviso-96.png'];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(COPIA).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n !== COPIA).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Com internet, sempre a versão nova; sem internet (ou demorando), a cópia guardada.
self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  const endereco = new URL(request.url);
  if (request.method !== 'GET' || endereco.origin !== location.origin || endereco.pathname.endsWith('.apk')) return;
  ev.respondWith((async () => {
    const copia = await caches.open(COPIA);
    const guardada = await copia.match(request, { ignoreSearch: true });
    const daRede = fetch(request).then((r) => {
      if (r.ok) copia.put(request, r.clone());
      return r;
    });
    if (!guardada) return daRede;
    const demora = new Promise((ok) => setTimeout(() => ok(guardada), 3000));
    return Promise.race([daRede.catch(() => guardada), demora]);
  })());
});

self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  const aviso = ev.notification.data;
  ev.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (ev.action === 'entrar') {
      await self.clients.openWindow(aviso.link);
      if (abertas.length) abertas[0].postMessage({ acao: 'entrar', aviso });
    } else if (ev.action) {
      if (abertas.length) abertas[0].postMessage({ acao: ev.action, aviso });
      else await self.clients.openWindow(`./#acao=${ev.action}&aviso=${encodeURIComponent(JSON.stringify(aviso))}`);
    } else if (abertas.length) await abertas[0].focus();
    else await self.clients.openWindow('./');
  })());
});
