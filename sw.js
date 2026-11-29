const CACHE_PREFIX = 'plainchant-prose-';
const CACHE_NAME = 'plainchant-prose-v15';
const APP_FILES = [
    './',
    'index.html',
    'app.html',
    'src/home.css',
    'manifest.webmanifest',
    'icons/icon.svg',
    'icons/apple-touch-icon.png',
    'src/styles.css',
    'src/project.js',
    'src/library.js',
    'src/store-schema.js',
    'src/book-recovery.js',
    'src/store.js',
    'src/filesync.js',
    'src/finding.js',
    'src/zip.js',
    'src/book-archive.js',
    'src/book-index.js',
    'src/splice.js',
    'src/prose.js',
    'src/stats.js',
    'src/narration.js',
    'src/prose-xhtml.js',
    'src/book-change.js',
    'src/book-versions.js',
    'src/markdown-export.js',
    'src/shortcuts.js',
    'src/xml-ast.js',
    'src/book-template.js',
    'src/book.js',
    'src/book-export.js',
    'src/epub-handoff.js',
    'src/docx-export.js',
    'src/epub.js',
    'src/docx.js',
    'src/app/core.js',
    'src/app/book-persistence.js',
    'src/app/book-sync.js',
    'src/app/tauri-book-folder.js',
    'src/app/dialogs.js',
    'src/app/legacy-recovery-ui.js',
    'src/app/book-library-ui.js',
    'src/app/book-editor-ui.js',
    'src/app/book-hints-ui.js',
    'src/app/book-preview-ui.js',
    'src/app/book-binder-ui.js',
    'src/app/book-corkboard-ui.js',
    'src/app/book-find-ui.js',
    'src/app/book-handoff-ui.js',
    'src/app/book-stats-ui.js',
    'src/app/book-folder-ui.js',
    'src/app/book-versions-ui.js',
    'src/app/book-export-ui.js',
    'src/app/settings.js',
    'src/app/help.js',
    'src/app/offline.js',
    'src/app/main.js',
    'fonts/courier-prime-latin-ext-400-normal.woff2',
    'fonts/courier-prime-latin-400-normal.woff2',
    'fonts/courier-prime-latin-ext-400-italic.woff2',
    'fonts/courier-prime-latin-400-italic.woff2',
    'fonts/courier-prime-latin-ext-700-normal.woff2',
    'fonts/courier-prime-latin-700-normal.woff2',
    'fonts/courier-prime-latin-ext-700-italic.woff2',
    'fonts/courier-prime-latin-700-italic.woff2',
    'fonts/inter-latin-ext-400-normal.woff2',
    'fonts/inter-latin-400-normal.woff2',
    'fonts/inter-latin-ext-600-normal.woff2',
    'fonts/inter-latin-600-normal.woff2',
    'fonts/eb-garamond-latin-ext-400-normal.woff2',
    'fonts/eb-garamond-latin-400-normal.woff2',
    'fonts/eb-garamond-latin-ext-400-italic.woff2',
    'fonts/eb-garamond-latin-400-italic.woff2',
    'fonts/eb-garamond-latin-ext-600-normal.woff2',
    'fonts/eb-garamond-latin-600-normal.woff2',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png'
];

// Network first (P0-07, D-019, P5-01, D-052): online, every file comes from the server, revalidated past the HTTP
// cache, and refreshes the stored copy, so an update shows on the next load; offline or on 5xx outage, the stored
// copy answers. Copies are keyed without the query string and confined to APP_URLS. caches.match() would search
// every cache on the origin, including another app's, so only Prose's own cache is read or written (D-013).
const baseHref = (self.location && self.location.href) || (self.location.origin + '/');
const cacheKey = (url) => { const u = new URL(url, baseHref); u.search = ''; u.hash = ''; return u.href; };
const APP_URLS = new Set(APP_FILES.map((f) => cacheKey(f)));

// cache: 'reload' skips the browser's HTTP cache, so the copy kept for offline use is the server's current one.
// Failed installs for a brand-new cache remove the partial cache without touching any existing active cache.
self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.keys().then((existing) => {
            const existed = existing.includes(CACHE_NAME);
            return caches.open(CACHE_NAME)
                .then((c) => c.addAll(APP_FILES.map((f) => new Request(f, { cache: 'reload', credentials: 'same-origin' }))))
                .then(() => self.skipWaiting())
                .catch((err) => {
                    const cleanup = !existed ? caches.delete(CACHE_NAME).catch(() => {}) : Promise.resolve();
                    return cleanup.then(() => Promise.reject(err));
                });
        })
    );
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        // Only Prose's own old caches: another app on the same origin keeps its cache.
        caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
    const key = cacheKey(req.url);
    const fromCache = () => caches.open(CACHE_NAME).then((c) => c.match(key)).then((hit) => hit || Response.error());
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
        if (!res) return fromCache();
        if (!res.ok) {
            if (res.status >= 500) {
                return caches.open(CACHE_NAME).then((c) => c.match(key)).then((hit) => hit || res);
            }
            return res;
        }
        const sameOrigin = !res.url || new URL(res.url, baseHref).origin === self.location.origin;
        const basic = !res.type || res.type === 'basic';
        if (!sameOrigin || !basic || !APP_URLS.has(key)) return res;
        const copy = res.clone();
        return caches.open(CACHE_NAME).then((c) => c.put(key, copy)).catch(() => {}).then(() => res);
    }, fromCache));
});
