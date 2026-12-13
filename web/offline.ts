import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'

// The production shell can reopen offline. API requests and book data never enter this cache.
export function offlineShell(): Plugin {
  return {
    name: 'ink-and-echo-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const urls = [
        '/',
        '/mountains.webp',
        '/window.webp',
        '/shore.webp',
        ...Object.keys(bundle).map((name) => '/' + name),
      ]
      const html = bundle['index.html']
      const version = createHash('sha256')
        .update(urls.join('|'))
        .update(html?.type === 'asset' ? html.source : '')
        .digest('hex')
        .slice(0, 16)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `
const current = 'ink-and-echo-shell-${version}';
const files = ${JSON.stringify(urls)};
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(current);
  await cache.addAll(files.map(path => new Request(path, { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if ((name.startsWith('ink-and-echo-shell-') || name.startsWith('folio-shell-')) && name !== current) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !files.includes(url.pathname)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const online = await fetch(event.request, { cache: 'no-cache' });
        if (online.ok) return online;
      } catch { /* Use the last complete build offline. */ }
      return (await (await caches.open(current)).match('/index.html')) || Response.error();
    })());
    return;
  }
  event.respondWith(caches.open(current).then(async c => (await c.match(url.pathname)) || fetch(event.request)));
});`,
      })
    },
  }
}
