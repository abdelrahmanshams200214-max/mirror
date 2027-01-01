const CACHE_NAME = 'mirror-shell-v5';

const CORE_SHELL_URLS = [
  '/manifest.webmanifest',
  '/icon.svg',
  '/theme-init.js',
  '/ar',
  '/en',
  '/ar/today',
  '/en/today',
  '/ar/goals',
  '/en/goals',
  '/ar/periods',
  '/en/periods',
  '/ar/habits',
  '/en/habits',
  '/ar/progress',
  '/en/progress',
  '/ar/progress/obstacles',
  '/en/progress/obstacles',
  '/ar/import',
  '/en/import',
  '/ar/onboarding',
  '/en/onboarding',
];

function isExcludedUrl(url) {
  if (url.origin !== self.location.origin) return true;
  if (
    url.hostname === 'supabase.co' ||
    url.hostname.endsWith('.supabase.co')
  ) {
    return true;
  }
  if (
    url.pathname === '/auth' ||
    url.pathname.startsWith('/auth/') ||
    /^\/(ar|en)\/auth(?:\/|$)/.test(url.pathname) ||
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/')
  ) {
    return true;
  }
  return false;
}

function isStaticAsset(url) {
  if (url.pathname.startsWith('/_next/static/')) return true;
  if (url.pathname === '/icon.svg' || url.pathname === '/manifest.webmanifest') {
    return true;
  }
  return /\.(?:js|css|woff2?|svg|png|ico|webp)$/i.test(url.pathname);
}

function extractNextStaticAssets(htmlText) {
  const found = new Set();
  const re = /(?:src|href)=["'](\/_next\/static\/[^"'?#]+)["']/g;
  let match = re.exec(htmlText);
  while (match) {
    if (match[1]) found.add(match[1]);
    match = re.exec(htmlText);
  }
  return Array.from(found);
}

async function warmStaticUrls(cache, urls) {
  const unique = Array.from(new Set(urls)).filter((u) => {
    try {
      const parsed = new URL(u, self.location.origin);
      return !isExcludedUrl(parsed);
    } catch {
      return false;
    }
  });
  await Promise.allSettled(
    unique.map(async (assetUrl) => {
      const existing = await cache.match(assetUrl);
      if (existing) return;
      const resp = await fetch(assetUrl, { credentials: 'same-origin' });
      if (resp && resp.ok) {
        await cache.put(assetUrl, resp.clone());
      }
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const discoveredAssets = [];

      await Promise.allSettled(
        CORE_SHELL_URLS.map(async (urlPath) => {
          const resp = await fetch(urlPath, { credentials: 'same-origin' });
          if (resp && resp.ok) {
            await cache.put(urlPath, resp.clone());
            const ct = resp.headers.get('content-type') || '';
            if (ct.includes('text/html')) {
              const html = await resp.text();
              for (const asset of extractNextStaticAssets(html)) {
                discoveredAssets.push(asset);
              }
            }
          }
        }),
      );

      if (discoveredAssets.length > 0) {
        await warmStaticUrls(cache, discoveredAssets);
      }

      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'WARM_ASSETS' && Array.isArray(data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        await warmStaticUrls(cache, data.urls);
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ warmed: true });
        }
      })(),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // ADR-11: strictly bypass cross-origin, *.supabase.co, /auth/*, and /api/*
  if (isExcludedUrl(url)) return;

  // Cache-First for immutable Next static chunks, CSS, local fonts, manifest, icons
  if (isStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached =
          (await cache.match(request)) || (await cache.match(url.pathname));
        if (cached) return cached;
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          await cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })(),
    );
    return;
  }

  // Network-First with Cache-Fallback for document navigations
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            await cache.put(url.pathname, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const exact =
            (await cache.match(request)) || (await cache.match(url.pathname));
          if (exact) return exact;
          const fallbackPath = url.pathname.startsWith('/en')
            ? '/en/today'
            : '/ar/today';
          const localeFallback =
            (await cache.match(fallbackPath)) || (await cache.match('/ar'));
          if (localeFallback) return localeFallback;
          return new Response('', { status: 503 });
        }
      })(),
    );
    return;
  }

  // Network-First with Cache-Fallback for same-origin Next RSC flight requests
  if (
    request.headers.get('RSC') === '1' ||
    url.searchParams.has('_rsc')
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const rscKey = `${url.pathname}?__rsc`;
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            await cache.put(request, networkResponse.clone());
            await cache.put(rscKey, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cached =
            (await cache.match(request)) || (await cache.match(rscKey));
          if (cached) return cached;
          const cachedDoc = await cache.match(url.pathname);
          if (cachedDoc) return cachedDoc;
          return new Response(null, { status: 204 });
        }
      })(),
    );
  }
});
