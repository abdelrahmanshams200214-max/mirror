export interface ZipInputEntry {
  zipPath: string;
  data: Buffer | Uint8Array;
}

export interface ParsedZipEntry {
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  compressedData: Buffer;
}

export interface OtaManifestPayload {
  version: string;
  minNativeVersion: string;
  bundleUrl: string;
  sha256: string;
  apkUrl: string;
  publishedAt: string;
}

export interface CliOptions {
  outDir: string;
  distDir: string;
  version: string | null;
  minNativeVersion: string | null;
  publishedAt: string | null;
  dryRun: boolean;
}

export interface GenerateOtaOptions {
  repoRoot?: string;
  outDir?: string;
  distDir?: string;
  version?: string;
  minNativeVersion?: string;
  publishedAt?: string;
  dryRun?: boolean;
}

export interface GenerateOtaResult {
  version: string;
  minNativeVersion: string;
  fileCount: number;
  zipBytes: number;
  sha256: string;
  zipFilename: string;
  manifestFilename: string;
  manifest: OtaManifestPayload;
  outputDir: string | null;
  dryRun: boolean;
}

export function crc32(buffer: Buffer | Uint8Array): number;
export function computeSha256Hex(buffer: Buffer | Uint8Array): string;
export function normalizeZipPath(rawPath: string): string;
export function normalizeSemver(rawVersion: string, label?: string): string;
export function compareSemver(a: string, b: string): -1 | 0 | 1;
export function readAppVersion(repoRoot?: string): string;
export function readMinNativeVersion(repoRoot?: string): string;
export function collectFilesSorted(
  dirAbs: string,
): Array<{ absPath: string; zipPath: string }>;
export function buildDeterministicZip(entries: ZipInputEntry[]): Buffer;
export function listZipEntries(zipBuffer: Buffer): ParsedZipEntry[];
export function buildOtaManifestObject(params: {
  version: string;
  minNativeVersion: string;
  sha256: string;
  publishedAt?: string;
  repoReleasesDownloadBase?: string;
}): OtaManifestPayload;
export function parseCliArgs(argv: string[]): CliOptions;
export function generateOtaArtifacts(
  options?: GenerateOtaOptions,
): GenerateOtaResult;
