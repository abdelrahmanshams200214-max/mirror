'use client';

import { useEffect } from 'react';
import { isNativeAndroid } from '@/lib/platform/runtime';

function collectCurrentStaticUrls(): string[] {
  const urls = new Set<string>();
  const origin = window.location.origin;

  const nodes = document.querySelectorAll('script[src], link[href]');
  nodes.forEach((node) => {
    const raw = node.getAttribute('src') ?? node.getAttribute('href');
    if (!raw) return;
    try {
      const parsed = new URL(raw, origin);
      if (
        parsed.origin === origin &&
        (parsed.pathname.startsWith('/_next/static/') ||
          parsed.pathname === '/icon.svg' ||
          parsed.pathname === '/theme-init.js' ||
          parsed.pathname === '/manifest.webmanifest')
      ) {
        urls.add(parsed.pathname);
      }
    } catch {
      // Ignore malformed attribute
    }
  });

  if (typeof performance !== 'undefined' && performance.getEntriesByType) {
    const resources = performance.getEntriesByType('resource');
    for (const entry of resources) {
      try {
        const parsed = new URL(entry.name, origin);
        if (
          parsed.origin === origin &&
          parsed.pathname.startsWith('/_next/static/')
        ) {
          urls.add(parsed.pathname);
        }
      } catch {
        // Ignore
      }
    }
  }

  return Array.from(urls);
}

/**
 * Registers the PWA App Shell Service Worker (`/sw.js` — ADR-11) on Web/PWA
 * and warms active Next.js static chunks/fonts so offline reload works on first visit.
 * On Native Android (Capacitor WebView — ADR-21), skips registration and unregisters
 * any stale Service Worker to prevent cache conflicts with local assets and OTA bundles.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let cancelled = false;

    if (isNativeAndroid()) {
      void (async () => {
        try {
          const registrations =
            await navigator.serviceWorker.getRegistrations();
          await Promise.all(
            registrations.map((registration) => registration.unregister()),
          );
        } catch {
          // Ignore errors in restricted WebView contexts
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    async function registerSw() {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
        });
        const ready = await navigator.serviceWorker.ready;
        if (cancelled) return;
        const worker = ready.active ?? reg.active;
        if (worker) {
          const urls = collectCurrentStaticUrls();
          if (urls.length > 0) {
            worker.postMessage({ type: 'WARM_ASSETS', urls });
          }
        }
      } catch {
        // Silent fallback in restricted environments (e.g. private/test contexts)
      }
    }

    void registerSw();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
