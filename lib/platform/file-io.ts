import { isNativeAndroid } from './runtime';

export interface ExportTextFileParams {
  filename: string;
  content: string;
  mimeType: string;
  shareTitle?: string;
}

export interface ExportTextFileResult {
  ok: boolean;
  mode: 'web_download' | 'native_share';
}

function sanitizeExportFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? 'mirror-export.txt';
  const cleaned = base.replace(/[\u0000-\u001F\u007F<>:"|?*]+/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'mirror-export.txt';
  }
  return cleaned;
}

function isAllowedExternalUrl(rawUrl: string): {
  allowed: boolean;
  protocol: string;
  href: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') {
      return { allowed: true, protocol, href: parsed.toString() };
    }
    return { allowed: false, protocol, href: '' };
  } catch {
    return { allowed: false, protocol: '', href: '' };
  }
}

/**
 * Unified text export/share layer (ADR-21):
 * - Web/PWA: preserves exact `Blob` + `<a download>` flow.
 * - Native Android: writes UTF-8 (preserving `\uFEFF` BOM for CSV) into `Directory.Cache`
 *   and launches Android Share Sheet via `@capacitor/share` (zero storage permissions).
 */
export async function exportTextFile(
  params: ExportTextFileParams,
): Promise<ExportTextFileResult> {
  const safeFilename = sanitizeExportFilename(params.filename);

  if (isNativeAndroid()) {
    try {
      const [{ Directory, Encoding, Filesystem }, { Share }] = await Promise.all([
        import('@capacitor/filesystem'),
        import('@capacitor/share'),
      ]);

      await Filesystem.writeFile({
        path: safeFilename,
        data: params.content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });

      const { uri } = await Filesystem.getUri({
        path: safeFilename,
        directory: Directory.Cache,
      });

      await Share.share({
        title: params.shareTitle ?? safeFilename,
        dialogTitle: params.shareTitle ?? safeFilename,
        url: uri,
      });

      return { ok: true, mode: 'native_share' };
    } catch {
      return { ok: false, mode: 'native_share' };
    }
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { ok: false, mode: 'web_download' };
  }

  const blob = new Blob([params.content], { type: params.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeFilename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return { ok: true, mode: 'web_download' };
}

/**
 * Opens an external `https://`, `http://`, or `mailto:` URL safely:
 * - Native Android: opens web links in `@capacitor/browser` (Custom Tabs) and delegates `mailto:`.
 * - Web/PWA: opens in a new tab with `noopener,noreferrer`.
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  const checked = isAllowedExternalUrl(url);
  if (!checked.allowed) return false;

  if (isNativeAndroid()) {
    if (checked.protocol === 'mailto:') {
      try {
        if (typeof window !== 'undefined') {
          window.location.href = checked.href;
          return true;
        }
        return false;
      } catch {
        return false;
      }
    }

    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url: checked.href });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined') return false;
  if (checked.protocol === 'mailto:') {
    window.location.href = checked.href;
    return true;
  }
  window.open(checked.href, '_blank', 'noopener,noreferrer');
  return true;
}
