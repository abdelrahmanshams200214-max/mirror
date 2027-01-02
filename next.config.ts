import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./lib/i18n/request.ts');

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://*.supabase.co",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const isCapacitorBuild = process.env.NEXT_BUILD_TARGET === 'capacitor';

const nextConfig: NextConfig = isCapacitorBuild
  ? {
      poweredByHeader: false,
      output: 'export',
      trailingSlash: true,
      images: { unoptimized: true },
      env: {
        NEXT_PUBLIC_BUILD_TARGET: 'capacitor',
      },
    }
  : {
      poweredByHeader: false,
      async headers() {
        return [
          {
            source: '/sw.js',
            headers: [
              ...securityHeaders,
              { key: 'Service-Worker-Allowed', value: '/' },
              {
                key: 'Cache-Control',
                value: 'no-cache, no-store, must-revalidate',
              },
            ],
          },
          {
            source: '/(.*)',
            headers: securityHeaders,
          },
        ];
      },
    };

export default withNextIntl(nextConfig);
