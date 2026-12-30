// Guarda o aplicativo no telemóvel para abrir sem internet. Os lançamentos não passam por aqui.
const VERSAO = 'diario-8';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'regras.js', 'dados.js', 'cartao.js', 'zip.js', 'fotos.js', 'nuvem.js', 'pdf.js', 'manifest.webmanifest', 'icones/192.png', 'icones/512.png', 'icones/mascara-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('diario-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'atualizar') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(c =>
    c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request))));
});
