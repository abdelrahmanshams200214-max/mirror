import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { APP_VERSION, MIN_NATIVE_VERSION } from '@/lib/data/constants';
import { parseOtaManifest } from '@/lib/native/ota-updater';
import {
  buildDeterministicZip,
  buildOtaManifestObject,
  compareSemver,
  computeSha256Hex,
  crc32,
  generateOtaArtifacts,
  listZipEntries,
  normalizeZipPath,
  parseCliArgs,
  readAppVersion,
  readMinNativeVersion,
} from '../../scripts/generate-ota-manifest.mjs';

const tempDirs: string[] = [];

function createTempFixtureDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-ota-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('OTA Bundle & Manifest Generator (pure Node POSIX ZIP + SHA-256)', () => {
  it('normalizes Windows backslashes to strict POSIX forward slashes and rejects traversal', () => {
    expect(normalizeZipPath('ar\\goals\\detail\\index.html')).toBe(
      'ar/goals/detail/index.html',
    );
    expect(normalizeZipPath('./_next\\static\\chunks\\app.js')).toBe(
      '_next/static/chunks/app.js',
    );
    expect(() => normalizeZipPath('../evil.txt')).toThrow(/Unsafe/);
    expect(() => normalizeZipPath('ar\\..\\en\\index.html')).toThrow(/Unsafe/);
    expect(() => normalizeZipPath('bad\u0000name.js')).toThrow(/control/);
    expect(() => normalizeZipPath('')).toThrow(/non-empty/);
  });

  it('builds a valid deterministic ZIP with PK\\x03\\x04 header, POSIX paths, valid CRC32 & inflateRawSync decompression', () => {
    const htmlContent = Buffer.from(
      '<!doctype html><html dir="rtl" lang="ar"><body>مرآة — Mirror</body></html>'.repeat(
        8,
      ),
      'utf8',
    );
    const tinyContent = Buffer.from('ok', 'utf8');

    const zipA = buildDeterministicZip([
      { zipPath: 'ar\\today\\index.html', data: htmlContent },
      { zipPath: '_next\\static\\flag.txt', data: tinyContent },
      { zipPath: 'index.html', data: Buffer.from('root', 'utf8') },
    ]);

    const zipB = buildDeterministicZip([
      { zipPath: 'index.html', data: Buffer.from('root', 'utf8') },
      { zipPath: '_next/static/flag.txt', data: tinyContent },
      { zipPath: 'ar/today/index.html', data: htmlContent },
    ]);

    // Valid ZIP local file header signature: PK\x03\x04
    expect(zipA.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');
    // Byte-for-byte deterministic regardless of input ordering or backslash style
    expect(zipA.equals(zipB)).toBe(true);

    const entries = listZipEntries(zipA);
    expect(entries.map((e) => e.name)).toEqual([
      '_next/static/flag.txt',
      'ar/today/index.html',
      'index.html',
    ]);

    // Strictly forward slashes — zero backslashes anywhere in entry names
    for (const entry of entries) {
      expect(entry.name.includes('\\')).toBe(false);
    }

    const expectedMap = new Map<string, Buffer>([
      ['_next/static/flag.txt', tinyContent],
      ['ar/today/index.html', htmlContent],
      ['index.html', Buffer.from('root', 'utf8')],
    ]);

    for (const entry of entries) {
      const actual =
        entry.method === 8
          ? zlib.inflateRawSync(entry.compressedData)
          : entry.compressedData;
      const expected = expectedMap.get(entry.name)!;
      expect(actual.equals(expected)).toBe(true);
      expect(entry.uncompressedSize).toBe(expected.length);
      expect(entry.crc32).toBe(crc32(expected));
    }
  });

  it('generates zip + manifest whose SHA-256 matches file bytes and passes parseOtaManifest()', () => {
    const root = createTempFixtureDir();
    const outDir = path.join(root, 'out');
    const distDir = path.join(root, 'dist-ota');

    fs.mkdirSync(path.join(outDir, 'ar', 'today'), { recursive: true });
    fs.mkdirSync(path.join(outDir, '_next', 'static'), { recursive: true });

    const todayHtml = Buffer.from(
      '<html><body><main>اليوم — Today</main></body></html>'.repeat(6),
      'utf8',
    );
    const cssAsset = Buffer.from('body { background: #080c10; color: #f1f5f9; }', 'utf8');
    fs.writeFileSync(path.join(outDir, 'index.html'), '<!doctype html><a href="/ar/">مرآة</a>');
    fs.writeFileSync(path.join(outDir, 'ar', 'today', 'index.html'), todayHtml);
    fs.writeFileSync(path.join(outDir, '_next', 'static', 'app.css'), cssAsset);

    const fixedIso = '2027-01-02T08:00:00.000Z';
    const result = generateOtaArtifacts({
      repoRoot: root,
      outDir: 'out',
      distDir: 'dist-ota',
      version: '1.4.0',
      minNativeVersion: '1.4.0',
      publishedAt: fixedIso,
      dryRun: false,
    });

    const zipAbs = path.join(distDir, 'mirror-ota-v1.4.0.zip');
    const manifestAbs = path.join(distDir, 'ota-manifest.json');
    expect(fs.existsSync(zipAbs)).toBe(true);
    expect(fs.existsSync(manifestAbs)).toBe(true);

    const zipBytes = fs.readFileSync(zipAbs);
    expect(zipBytes.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');

    const actualSha256 = computeSha256Hex(zipBytes);
    expect(actualSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(result.sha256).toBe(actualSha256);

    const diskManifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8'));
    expect(diskManifest).toEqual({
      version: '1.4.0',
      minNativeVersion: '1.4.0',
      bundleUrl:
        'https://github.com/abdelrahmanshams200214-max/mirror/releases/download/v1.4.0/mirror-ota-v1.4.0.zip',
      sha256: actualSha256,
      apkUrl:
        'https://github.com/abdelrahmanshams200214-max/mirror/releases/download/v1.4.0/mirror-v1.4.0-release.apk',
      publishedAt: fixedIso,
    });

    // Must pass the exact runtime validator in lib/native/ota-updater.ts
    expect(parseOtaManifest(diskManifest)).toEqual(diskManifest);

    // Every entry inside disk zip uses POSIX forward slashes and decompresses cleanly
    const entries = listZipEntries(zipBytes);
    expect(entries.map((e) => e.name)).toEqual([
      '_next/static/app.css',
      'ar/today/index.html',
      'index.html',
    ]);
    const htmlEntry = entries.find((e) => e.name === 'ar/today/index.html')!;
    const inflatedHtml =
      htmlEntry.method === 8
        ? zlib.inflateRawSync(htmlEntry.compressedData)
        : htmlEntry.compressedData;
    expect(inflatedHtml.equals(todayHtml)).toBe(true);
  });

  it('supports --dry-run without creating dist-ota inside the workspace', () => {
    const root = createTempFixtureDir();
    const outDir = path.join(root, 'out');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), '<html>ok</html>');

    const res = generateOtaArtifacts({
      repoRoot: root,
      outDir: 'out',
      distDir: 'dist-ota',
      version: 'v1.4.2',
      minNativeVersion: '1.4.0',
      dryRun: true,
    });

    expect(res.dryRun).toBe(true);
    expect(res.outputDir).toBeNull();
    expect(fs.existsSync(path.join(root, 'dist-ota'))).toBe(false);
    expect(parseOtaManifest(res.manifest)).not.toBeNull();
  });

  it('parses CLI flags and rejects unknown flags or malformed SHA-256', () => {
    expect(
      parseCliArgs([
        '--out-dir',
        'out',
        '--dist-dir',
        'dist-ota',
        '--version',
        '1.4.0',
        '--min-native-version',
        '1.4.0',
        '--dry-run',
      ]),
    ).toEqual({
      outDir: 'out',
      distDir: 'dist-ota',
      version: '1.4.0',
      minNativeVersion: '1.4.0',
      publishedAt: null,
      dryRun: true,
    });

    expect(() => parseCliArgs(['--unknown'])).toThrow(/Unknown CLI flag/);
    expect(() => parseCliArgs(['--version'])).toThrow(/Missing value/);
    expect(() =>
      buildOtaManifestObject({
        version: '1.4.0',
        minNativeVersion: '1.4.0',
        sha256: 'short',
      }),
    ).toThrow(/SHA-256/);
  });

  it('auto-reads minNativeVersion (1.4.0) with version (1.4.1) from lib/data/constants.ts and honors override priority', () => {
    const prevEnv = process.env.MIRROR_MIN_NATIVE_VERSION;
    delete process.env.MIRROR_MIN_NATIVE_VERSION;
    try {
      // Real repo constants verification
      expect(readAppVersion(process.cwd())).toBe(APP_VERSION);
      expect(readMinNativeVersion(process.cwd())).toBe(MIN_NATIVE_VERSION);

      const root = createTempFixtureDir();
      const outDir = path.join(root, 'out');
      const constantsDir = path.join(root, 'lib', 'data');
      fs.mkdirSync(outDir, { recursive: true });
      fs.mkdirSync(constantsDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'index.html'), '<html>ok</html>');
      fs.writeFileSync(
        path.join(constantsDir, 'constants.ts'),
        "export const APP_VERSION = '1.4.1' as const;\nexport const MIN_NATIVE_VERSION = '1.4.0' as const;\n",
        'utf8',
      );

      // 1. Default reads from constants.ts — NEVER mirrors APP_VERSION
      const fromConstants = generateOtaArtifacts({
        repoRoot: root,
        outDir: 'out',
        dryRun: true,
      });
      expect(fromConstants.version).toBe('1.4.1');
      expect(fromConstants.minNativeVersion).toBe('1.4.0');
      expect(fromConstants.manifest.minNativeVersion).toBe('1.4.0');

      // 2. Env var overrides constants.ts
      process.env.MIRROR_MIN_NATIVE_VERSION = '1.4.1';
      const fromEnv = generateOtaArtifacts({
        repoRoot: root,
        outDir: 'out',
        dryRun: true,
      });
      expect(fromEnv.minNativeVersion).toBe('1.4.1');

      // 3. Explicit option / --min-native overrides env var
      const parsedAlias = parseCliArgs(['--min-native', '1.4.0', '--dry-run']);
      expect(parsedAlias.minNativeVersion).toBe('1.4.0');
      const fromExplicit = generateOtaArtifacts({
        repoRoot: root,
        outDir: 'out',
        minNativeVersion: parsedAlias.minNativeVersion ?? undefined,
        dryRun: true,
      });
      expect(fromExplicit.minNativeVersion).toBe('1.4.0');
    } finally {
      if (prevEnv === undefined) {
        delete process.env.MIRROR_MIN_NATIVE_VERSION;
      } else {
        process.env.MIRROR_MIN_NATIVE_VERSION = prevEnv;
      }
    }
  });

  it('rejects minNativeVersion > version using strict SemVer precedence', () => {
    expect(compareSemver('1.4.0', '1.4.1')).toBe(-1);
    expect(compareSemver('1.4.1', '1.4.1')).toBe(0);
    expect(compareSemver('1.4.2', '1.4.1')).toBe(1);
    expect(compareSemver('1.4.1', '1.4.1-beta.1')).toBe(1);

    const root = createTempFixtureDir();
    const outDir = path.join(root, 'out');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), '<html>ok</html>');

    expect(() =>
      generateOtaArtifacts({
        repoRoot: root,
        outDir: 'out',
        version: '1.4.1',
        minNativeVersion: '1.4.2',
        dryRun: true,
      }),
    ).toThrow(/minNativeVersion \(1\.4\.2\) cannot be greater than version \(1\.4\.1\)/);

    expect(() =>
      generateOtaArtifacts({
        repoRoot: root,
        outDir: 'out',
        version: '1.4.1-beta.1',
        minNativeVersion: '1.4.1',
        dryRun: true,
      }),
    ).toThrow(/minNativeVersion \(1\.4\.1\) cannot be greater than version \(1\.4\.1-beta\.1\)/);

    expect(() =>
      buildOtaManifestObject({
        version: '1.4.1',
        minNativeVersion: '2.0.0',
        sha256: 'a'.repeat(64),
      }),
    ).toThrow(/cannot be greater than version/);
  });

  it('rejects forbidden PWA files (sw.js or manifest.webmanifest) inside outDir', () => {
    const rootSw = createTempFixtureDir();
    const outSw = path.join(rootSw, 'out');
    fs.mkdirSync(outSw, { recursive: true });
    fs.writeFileSync(path.join(outSw, 'index.html'), '<html>ok</html>');
    fs.writeFileSync(path.join(outSw, 'sw.js'), 'self.addEventListener("fetch", () => {});');

    expect(() =>
      generateOtaArtifacts({
        repoRoot: rootSw,
        outDir: 'out',
        version: '1.4.1',
        minNativeVersion: '1.4.0',
        dryRun: true,
      }),
    ).toThrow(/Forbidden PWA file "sw\.js"/);

    const rootManifest = createTempFixtureDir();
    const outManifest = path.join(rootManifest, 'out');
    fs.mkdirSync(outManifest, { recursive: true });
    fs.writeFileSync(path.join(outManifest, 'index.html'), '<html>ok</html>');
    fs.writeFileSync(path.join(outManifest, 'manifest.webmanifest'), '{}');

    expect(() =>
      generateOtaArtifacts({
        repoRoot: rootManifest,
        outDir: 'out',
        version: '1.4.1',
        minNativeVersion: '1.4.0',
        dryRun: true,
      }),
    ).toThrow(/Forbidden PWA file "manifest\.webmanifest"/);
  });
});
