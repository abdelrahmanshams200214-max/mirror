import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STASH_DIR = path.join(ROOT, '.capacitor-build-stash');
const NEXT_DIR = path.join(ROOT, '.next');
const OUT_DIR = path.join(ROOT, 'out');
const NEXT_BIN = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

/**
 * Server-only / dynamic files temporarily stashed during Next.js `output: 'export'` builds.
 * Restored unconditionally in `finally` and on SIGINT/SIGTERM/uncaughtException.
 */
const STASH_TARGETS = [
  'proxy.ts',
  'app/manifest.ts',
  'app/auth/callback/route.ts',
  'app/[locale]/(app)/goals/[id]/page.tsx',
  'app/[locale]/(app)/goals/[id]/edit/page.tsx',
  'app/[locale]/(app)/habits/[id]/edit/page.tsx',
  'app/[locale]/(app)/periods/[id]/edit/page.tsx',
  'app/[locale]/(app)/progress/week/[start]/page.tsx',
];

const stashedFiles = [];
let restored = false;

function moveFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    fs.unlinkSync(src);
  }
}

function restoreStashedFiles() {
  if (restored) return;
  restored = true;

  const restoreErrors = [];
  for (let i = stashedFiles.length - 1; i >= 0; i -= 1) {
    const entry = stashedFiles[i];
    if (fs.existsSync(entry.stashAbs)) {
      try {
        moveFileSafe(entry.stashAbs, entry.origAbs);
      } catch (err) {
        restoreErrors.push(`${entry.rel}: ${String(err)}`);
      }
    }
  }

  if (restoreErrors.length === 0 && fs.existsSync(STASH_DIR)) {
    fs.rmSync(STASH_DIR, { recursive: true, force: true });
  } else if (restoreErrors.length > 0) {
    console.error(
      `build:capacitor WARNING — failed to restore some stashed files:\n${restoreErrors.join('\n')}`,
    );
  }
}

function handleTermination(signal) {
  restoreStashedFiles();
  process.exit(signal === 'SIGINT' ? 130 : 143);
}

process.once('SIGINT', () => handleTermination('SIGINT'));
process.once('SIGTERM', () => handleTermination('SIGTERM'));
process.once('uncaughtException', (err) => {
  console.error('build:capacitor fatal error:', err);
  restoreStashedFiles();
  process.exit(1);
});

function writeRootRedirectHtml() {
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#080c10" />
    <meta http-equiv="refresh" content="0;url=/ar/" />
    <title>مرآة — Mirror</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #080c10;
        color: #f1f5f9;
        font-family: system-ui, -apple-system, sans-serif;
      }
      a {
        color: #34d399;
        text-decoration: none;
        font-weight: 600;
      }
    </style>
  </head>
  <body>
    <a href="/ar/">مرآة — Mirror</a>
  </body>
</html>
`;
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html, 'utf8');
}

function cleanupAndVerifyNoPwaLeakage() {
  for (const rel of ['sw.js', 'manifest.webmanifest']) {
    const targetAbs = path.join(OUT_DIR, rel);
    if (fs.existsSync(targetAbs)) {
      fs.rmSync(targetAbs, { force: true });
    }
    if (fs.existsSync(targetAbs)) {
      throw new Error(
        `build:capacitor PWA leakage check FAILED — ${rel} still exists in out/`,
      );
    }
  }

  for (const relHtml of ['ar/today/index.html', 'en/today/index.html']) {
    const htmlAbs = path.join(OUT_DIR, relHtml);
    if (!fs.existsSync(htmlAbs)) {
      throw new Error(
        `build:capacitor verification FAILED — missing expected page out/${relHtml}`,
      );
    }
    const html = fs.readFileSync(htmlAbs, 'utf8');
    if (/\brel\s*=\s*["']manifest["']/i.test(html)) {
      throw new Error(
        `build:capacitor PWA leakage check FAILED — found rel="manifest" in out/${relHtml}`,
      );
    }
  }
}

function main() {
  if (fs.existsSync(STASH_DIR)) {
    const leftover = fs.readdirSync(STASH_DIR);
    if (leftover.length > 0) {
      throw new Error(
        `Existing ${STASH_DIR} is not empty. Inspect and recover files before running build:capacitor.`,
      );
    }
    fs.rmSync(STASH_DIR, { recursive: true, force: true });
  }

  let exitCode = 1;
  try {
    for (const rel of STASH_TARGETS) {
      const origAbs = path.join(ROOT, rel);
      if (!fs.existsSync(origAbs)) continue;
      const stashAbs = path.join(STASH_DIR, rel);
      moveFileSafe(origAbs, stashAbs);
      stashedFiles.push({ rel, origAbs, stashAbs });
    }

    if (fs.existsSync(NEXT_DIR)) {
      fs.rmSync(NEXT_DIR, { recursive: true, force: true });
    }
    if (fs.existsSync(OUT_DIR)) {
      fs.rmSync(OUT_DIR, { recursive: true, force: true });
    }

    const result = spawnSync(process.execPath, [NEXT_BIN, 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        NEXT_BUILD_TARGET: 'capacitor',
        NEXT_PUBLIC_BUILD_TARGET: 'capacitor',
      },
    });

    if (result.error) {
      throw result.error;
    }

    if (result.status !== 0) {
      exitCode = result.status ?? 1;
      return;
    }

    writeRootRedirectHtml();
    cleanupAndVerifyNoPwaLeakage();
    exitCode = 0;
  } finally {
    restoreStashedFiles();
  }

  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

main();
