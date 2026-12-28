/* Faz o webapp abrir sem internet e cuida dos botões da notificação. */
const COPIA = 'minhas-tarefas-VERSAO'; // a automação põe aqui o número de cada publicação
const ARQUIVOS = ['./', 'estilo.css', 'config.js', 'regras.js', 'desempenho.js', 'dados.js', 'app.js', 'relogio.js',
  'sons/reuniao.ogg', 'sons/importante.ogg', 'sons/rapido.ogg',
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

// Conta às páginas abertas o que foi feito na notificação: a que está avisando para o som e faz o que o botão diz.
async function contar(acao, aviso) {
  const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  abertas.forEach((p) => p.postMessage({ acao, aviso }));
  return abertas;
}
const SEM_ABRIR = ['concluir', 'adiar']; // o que a página faz sem precisar aparecer
self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  const aviso = ev.notification.data;
  const acao = ev.action || aviso.abre || ''; // tocar no aviso da parada é o mesmo que Responder
  ev.waitUntil((async () => {
    const abertas = await contar(acao, aviso);
    if (acao === 'entrar') await self.clients.openWindow(aviso.link);
    else if (!abertas.length) await self.clients.openWindow(acao ? `./#acao=${acao}&aviso=${encodeURIComponent(JSON.stringify(aviso))}` : './');
    else if (!SEM_ABRIR.includes(acao)) await abertas[0].focus();
  })());
});
self.addEventListener('notificationclose', (ev) => ev.waitUntil(contar('fechar', ev.notification.data)));
