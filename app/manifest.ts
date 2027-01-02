import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'مرآة — Mirror',
    short_name: 'مرآة',
    description: 'تتبّع الالتزام بالأهداف والعادات اليومية — Goal & Habit Commitment',
    start_url: '/ar',
    display: 'standalone',
    background_color: '#080c10',
    theme_color: '#080c10',
    orientation: 'portrait-primary',
    lang: 'ar',
    dir: 'rtl',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
