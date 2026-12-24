/* Faz o webapp abrir sem internet e cuida dos botões da notificação. */
const COPIA = 'minhas-tarefas-VERSAO'; // a automação põe aqui o número de cada publicação
const ARQUIVOS = ['./', 'estilo.css', 'config.js', 'regras.js', 'dados.js', 'app.js',
  'manifest.webmanifest', 'icones/icone.svg', 'icones/icone-192.png', 'icones/aviso-96.png'];

// Cada versão guarda a sua cópia inteira, para nunca misturar arquivo novo com antigo.
self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(COPIA)
    .then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n !== COPIA).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  ev.respondWith(caches.match(request, { cacheName: COPIA, ignoreSearch: true }).then((guardado) => guardado || fetch(request)));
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
