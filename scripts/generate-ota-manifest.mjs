import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const DEFAULT_REPO_RELEASES_DOWNLOAD_BASE =
  'https://github.com/abdelrahmanshams200214-max/mirror/releases/download';

const SEMVER_RE =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const NUMERIC_ID_RE = /^\d+$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;
const FORBIDDEN_OTA_BASENAMES = new Set(['sw.js', 'manifest.webmanifest']);
const CONSTANT_VERSION_PATTERNS = {
  APP_VERSION: /export\s+const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]/,
  MIN_NATIVE_VERSION: /export\s+const\s+MIN_NATIVE_VERSION\s*=\s*['"]([^'"]+)['"]/,
};

// Fixed DOS timestamp (1980-01-01 00:00:00) for deterministic ZIP output across OSes
const DOS_MOD_TIME = 0x0000;
const DOS_MOD_DATE = 0x0021;
const UTF8_FLAG = 0x0800;
const POSIX_FILE_EXTERNAL_ATTR = (0o100644 << 16) >>> 0;
const MAX_ZIP_ENTRIES = 0xffff;
const MAX_ZIP_SIZE = 0xffffffff;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Computes standard IEEE 802.3 unsigned 32-bit CRC32. */
export function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    const idx = (crc ^ buffer[i]) & 0xff;
    crc = (crc >>> 8) ^ CRC32_TABLE[idx];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Computes lowercase 64-character hex SHA-256 digest. */
export function computeSha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/** Normalizes any relative path to a strict POSIX forward-slash ZIP entry path. */
export function normalizeZipPath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    throw new Error('ZIP entry path must be a non-empty string');
  }
  if (CONTROL_CHAR_RE.test(rawPath)) {
    throw new Error(`ZIP entry path contains control characters: ${rawPath}`);
  }

  const normalized = rawPath
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');

  if (normalized.length === 0 || normalized.endsWith('/')) {
    throw new Error(`Invalid ZIP file entry path: ${rawPath}`);
  }

  const segments = normalized.split('/');
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') {
      throw new Error(`Unsafe ZIP entry path segment in "${rawPath}"`);
    }
  }

  return normalized;
}

function parseSemverParts(cleaned, label = 'version') {
  const match = SEMVER_RE.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid SemVer for ${label}: "${cleaned}"`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const prerelease = match[4] ? match[4].split('.') : [];
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch) ||
    prerelease.some((id) => id.length === 0)
  ) {
    throw new Error(`Invalid SemVer for ${label}: "${cleaned}"`);
  }
  return { major, minor, patch, prerelease };
}

/** Strips an optional leading `v` and validates strict SemVer format. */
export function normalizeSemver(rawVersion, label = 'version') {
  if (typeof rawVersion !== 'string') {
    throw new Error(`${label} must be a string`);
  }
  const cleaned = rawVersion.trim().replace(/^v/i, '');
  parseSemverParts(cleaned, label);
  return cleaned;
}

/**
 * Compares two SemVer strings (`a < b => -1`, `a === b => 0`, `a > b => 1`).
 * Build metadata is ignored and prerelease precedence follows SemVer 2.0.0.
 */
export function compareSemver(a, b) {
  const pa = parseSemverParts(normalizeSemver(a, 'versionA'), 'versionA');
  const pb = parseSemverParts(normalizeSemver(b, 'versionB'), 'versionB');

  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;

  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;

    const numA = NUMERIC_ID_RE.test(idA);
    const numB = NUMERIC_ID_RE.test(idB);
    if (numA && numB) {
      const valA = Number(idA);
      const valB = Number(idB);
      if (valA !== valB) return valA < valB ? -1 : 1;
      continue;
    }
    if (numA) return -1;
    if (numB) return 1;
    return idA < idB ? -1 : 1;
  }

  return 0;
}

function readVersionFromConstants(constantName, fallback, repoRoot = process.cwd()) {
  const constantsPath = path.join(repoRoot, 'lib', 'data', 'constants.ts');
  if (!fs.existsSync(constantsPath)) return fallback;
  const source = fs.readFileSync(constantsPath, 'utf8');
  const pattern = CONSTANT_VERSION_PATTERNS[constantName];
  const match = pattern.exec(source);
  return match ? normalizeSemver(match[1], constantName) : fallback;
}

/** Reads `APP_VERSION` from `lib/data/constants.ts`, defaulting to `'1.4.1'`. */
export function readAppVersion(repoRoot = process.cwd()) {
  return readVersionFromConstants('APP_VERSION', '1.4.1', repoRoot);
}

/** Reads `MIN_NATIVE_VERSION` from `lib/data/constants.ts`, defaulting to `'1.4.0'`. */
export function readMinNativeVersion(repoRoot = process.cwd()) {
  return readVersionFromConstants('MIN_NATIVE_VERSION', '1.4.0', repoRoot);
}

function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Recursively collects regular files inside `dirAbs` sorted deterministically by POSIX path. */
export function collectFilesSorted(dirAbs) {
  if (!fs.existsSync(dirAbs)) {
    throw new Error(`Input directory does not exist: ${dirAbs}`);
  }
  const stat = fs.statSync(dirAbs);
  if (!stat.isDirectory()) {
    throw new Error(`Input path is not a directory: ${dirAbs}`);
  }

  const files = [];

  function walk(currentAbs) {
    const entries = fs.readdirSync(currentAbs, { withFileTypes: true });
    entries.sort((a, b) => compareCodeUnits(a.name, b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullAbs = path.join(currentAbs, entry.name);
      if (entry.isDirectory()) {
        walk(fullAbs);
      } else if (entry.isFile()) {
        const rel = path.relative(dirAbs, fullAbs);
        const zipPath = normalizeZipPath(rel);
        files.push({ absPath: fullAbs, zipPath });
      }
    }
  }

  walk(dirAbs);
  files.sort((a, b) => compareCodeUnits(a.zipPath, b.zipPath));
  return files;
}

/**
 * Builds a deterministic, POSIX-path ZIP archive using only Node built-ins (`node:zlib`).
 * Uses deflate (method 8) whenever smaller than raw bytes, or store (method 0) otherwise.
 */
export function buildDeterministicZip(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('Cannot build OTA ZIP archive from an empty file list');
  }
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Too many ZIP entries (${entries.length} > ${MAX_ZIP_ENTRIES})`);
  }

  const prepared = entries.map((entry) => {
    const zipPath = normalizeZipPath(entry.zipPath);
    if (zipPath.includes('\\')) {
      throw new Error(`Backslash detected in normalized ZIP path: ${zipPath}`);
    }
    const rawData = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data);
    return { zipPath, rawData };
  });

  prepared.sort((a, b) => compareCodeUnits(a.zipPath, b.zipPath));

  const seenPaths = new Set();
  for (const item of prepared) {
    if (seenPaths.has(item.zipPath)) {
      throw new Error(`Duplicate ZIP entry path: ${item.zipPath}`);
    }
    seenPaths.add(item.zipPath);
  }

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const item of prepared) {
    const nameBuf = Buffer.from(item.zipPath, 'utf8');
    const uncompressedSize = item.rawData.length;
    const entryCrc = crc32(item.rawData);
    const deflated = zlib.deflateRawSync(item.rawData, { level: 9 });
    const useDeflate = deflated.length < uncompressedSize;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : item.rawData;
    const compressedSize = payload.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(UTF8_FLAG, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(DOS_MOD_TIME, 10);
    localHeader.writeUInt16LE(DOS_MOD_DATE, 12);
    localHeader.writeUInt32LE(entryCrc, 14);
    localHeader.writeUInt32LE(compressedSize, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4); // Unix creator + ZIP 2.0
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(UTF8_FLAG, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(DOS_MOD_TIME, 12);
    centralHeader.writeUInt16LE(DOS_MOD_DATE, 14);
    centralHeader.writeUInt32LE(entryCrc, 16);
    centralHeader.writeUInt32LE(compressedSize, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(POSIX_FILE_EXTERNAL_ATTR, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, payload);
    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + payload.length;
    if (offset > MAX_ZIP_SIZE) {
      throw new Error('ZIP archive exceeds 4GB standard ZIP32 limit');
    }
  }

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const part of centralParts) {
    centralDirSize += part.length;
  }

  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(prepared.length, 8);
  endRecord.writeUInt16LE(prepared.length, 10);
  endRecord.writeUInt32LE(centralDirSize, 12);
  endRecord.writeUInt32LE(centralDirOffset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, endRecord]);
}

/** Parses ZIP central directory records for verification & tests. */
export function listZipEntries(zipBuffer) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
    throw new Error('Buffer is too small to be a valid ZIP archive');
  }
  if (zipBuffer.readUInt32LE(0) !== 0x04034b50) {
    throw new Error('Missing ZIP local file header signature (PK\\x03\\x04)');
  }

  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Missing ZIP End of Central Directory record');
  }

  const entryCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  const entries = [];
  let cursor = centralOffset;
  for (let i = 0; i < entryCount; i += 1) {
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`Invalid central directory signature at offset ${cursor}`);
    }
    const method = zipBuffer.readUInt16LE(cursor + 10);
    const entryCrc = zipBuffer.readUInt32LE(cursor + 16);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
    const name = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedData = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    entries.push({
      name,
      method,
      crc32: entryCrc,
      compressedSize,
      uncompressedSize,
      compressedData,
    });

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

/** Builds the `ota-manifest.json` object matching `lib/native/ota-updater.ts`. */
export function buildOtaManifestObject({
  version,
  minNativeVersion,
  sha256,
  publishedAt,
  repoReleasesDownloadBase = DEFAULT_REPO_RELEASES_DOWNLOAD_BASE,
}) {
  const cleanVersion = normalizeSemver(version, 'version');
  const cleanMinNative = normalizeSemver(minNativeVersion, 'minNativeVersion');
  if (compareSemver(cleanMinNative, cleanVersion) > 0) {
    throw new Error(
      `minNativeVersion (${cleanMinNative}) cannot be greater than version (${cleanVersion})`,
    );
  }
  const cleanSha = String(sha256).trim().toLowerCase();
  if (!SHA256_RE.test(cleanSha)) {
    throw new Error(`Invalid SHA-256 hex digest: "${sha256}"`);
  }
  const isoDate = publishedAt ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(isoDate))) {
    throw new Error(`Invalid publishedAt ISO timestamp: "${isoDate}"`);
  }
  const base = repoReleasesDownloadBase.replace(/\/+$/, '');
  const tag = `v${cleanVersion}`;

  return {
    version: cleanVersion,
    minNativeVersion: cleanMinNative,
    bundleUrl: `${base}/${tag}/mirror-ota-v${cleanVersion}.zip`,
    sha256: cleanSha,
    apkUrl: `${base}/${tag}/mirror-v${cleanVersion}-release.apk`,
    publishedAt: isoDate,
  };
}

/** Parses CLI flags safely and strictly rejects unknown flags. */
export function parseCliArgs(argv) {
  const opts = {
    outDir: 'out',
    distDir: 'dist-ota',
    version: null,
    minNativeVersion: null,
    publishedAt: null,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
      continue;
    }
    const next = argv[i + 1];
    if (
      arg === '--out-dir' ||
      arg === '--dist-dir' ||
      arg === '--version' ||
      arg === '--min-native' ||
      arg === '--min-native-version' ||
      arg === '--published-at'
    ) {
      if (!next || next.startsWith('--')) {
        throw new Error(`Missing value for flag ${arg}`);
      }
      if (arg === '--out-dir') opts.outDir = next;
      if (arg === '--dist-dir') opts.distDir = next;
      if (arg === '--version') opts.version = next;
      if (arg === '--min-native' || arg === '--min-native-version') {
        opts.minNativeVersion = next;
      }
      if (arg === '--published-at') opts.publishedAt = next;
      i += 1;
      continue;
    }
    throw new Error(`Unknown CLI flag: ${arg}`);
  }

  return opts;
}

/** Generates `mirror-ota-v<version>.zip` and `ota-manifest.json` (cleaning temp dir in `--dry-run`). */
export function generateOtaArtifacts(options = {}) {
  const repoRoot = options.repoRoot ?? process.cwd();
  const outDirAbs = path.resolve(repoRoot, options.outDir ?? 'out');
  const version = normalizeSemver(
    options.version ?? readAppVersion(repoRoot),
    'version',
  );
  const envMinNative = process.env.MIRROR_MIN_NATIVE_VERSION?.trim() || null;
  const minNativeVersion = normalizeSemver(
    options.minNativeVersion ?? envMinNative ?? readMinNativeVersion(repoRoot),
    'minNativeVersion',
  );
  if (compareSemver(minNativeVersion, version) > 0) {
    throw new Error(
      `minNativeVersion (${minNativeVersion}) cannot be greater than version (${version})`,
    );
  }
  const dryRun = Boolean(options.dryRun);

  const collected = collectFilesSorted(outDirAbs);
  if (collected.length === 0) {
    throw new Error(`No files found in ${outDirAbs}. Run npm run build:capacitor first.`);
  }

  for (const item of collected) {
    const baseName = path.posix.basename(item.zipPath);
    if (FORBIDDEN_OTA_BASENAMES.has(baseName)) {
      throw new Error(
        `Forbidden PWA file "${item.zipPath}" found in OTA outDir. Ensure build:capacitor strips PWA artifacts before packaging.`,
      );
    }
  }

  const zipEntries = collected.map((item) => ({
    zipPath: item.zipPath,
    data: fs.readFileSync(item.absPath),
  }));

  const zipBuffer = buildDeterministicZip(zipEntries);
  const sha256 = computeSha256Hex(zipBuffer);
  const manifest = buildOtaManifestObject({
    version,
    minNativeVersion,
    sha256,
    publishedAt: options.publishedAt ?? new Date().toISOString(),
  });

  const zipFilename = `mirror-ota-v${version}.zip`;
  const manifestFilename = 'ota-manifest.json';

  const targetDirAbs = dryRun
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-ota-dryrun-'))
    : path.resolve(repoRoot, options.distDir ?? 'dist-ota');

  try {
    fs.mkdirSync(targetDirAbs, { recursive: true });
    const zipPathAbs = path.join(targetDirAbs, zipFilename);
    const manifestPathAbs = path.join(targetDirAbs, manifestFilename);

    fs.writeFileSync(zipPathAbs, zipBuffer);
    fs.writeFileSync(
      manifestPathAbs,
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8',
    );

    if (dryRun) {
      const diskZip = fs.readFileSync(zipPathAbs);
      const diskSha = computeSha256Hex(diskZip);
      if (diskSha !== manifest.sha256) {
        throw new Error('Dry-run verification failed: SHA-256 mismatch on disk');
      }
      const parsedEntries = listZipEntries(diskZip);
      for (const entry of parsedEntries) {
        if (entry.name.includes('\\')) {
          throw new Error(`Dry-run verification failed: backslash in ${entry.name}`);
        }
      }
      const diskManifest = JSON.parse(fs.readFileSync(manifestPathAbs, 'utf8'));
      if (diskManifest.version !== manifest.version || diskManifest.sha256 !== diskSha) {
        throw new Error('Dry-run verification failed: manifest mismatch on disk');
      }
    }

    return {
      version,
      minNativeVersion,
      fileCount: collected.length,
      zipBytes: zipBuffer.length,
      sha256,
      zipFilename,
      manifestFilename,
      manifest,
      outputDir: dryRun ? null : targetDirAbs,
      dryRun,
    };
  } finally {
    if (dryRun && fs.existsSync(targetDirAbs)) {
      fs.rmSync(targetDirAbs, { recursive: true, force: true });
    }
  }
}

const isDirectExecution = (() => {
  if (!process.argv[1]) return false;
  return (
    path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase()
  );
})();

if (isDirectExecution) {
  try {
    const cli = parseCliArgs(process.argv.slice(2));
    const result = generateOtaArtifacts(cli);
    const modeLabel = result.dryRun ? 'DRY-RUN (temp cleaned)' : result.outputDir;
    console.log(
      `generate-ota-manifest PASSED — ${result.zipFilename} (version=${result.version}, minNativeVersion=${result.minNativeVersion}, ${result.fileCount} files, ${result.zipBytes} bytes, sha256=${result.sha256}) -> ${modeLabel}`,
    );
  } catch (err) {
    console.error(
      `generate-ota-manifest FAILED — ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }
}
