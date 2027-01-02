import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const violations = [];

function addViolation(file, line, message) {
  violations.push(`${file}:${line} — ${message}`);
}

function getLineNumber(content, index) {
  return content.slice(0, index).split('\n').length;
}

const EXCLUDED_PATH_PREFIXES = [
  'docs/legacy-mvp/',
  'android/.gradle/',
  'android/app/build/',
  'android/build/',
  'android/app/src/main/assets/public/',
  'android/capacitor-cordova-android-plugins/',
  'dist-ota/',
  '.capacitor-build-stash/',
];

const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  '.next',
  '.gradle',
  'dist-ota',
  '.capacitor-build-stash',
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.jar',
  '.zip',
  '.apk',
]);

const ALLOWED_ANDROID_PERMISSIONS = new Set([
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
]);

function isExcludedPath(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  return EXCLUDED_PATH_PREFIXES.some(
    (prefix) =>
      normalized === prefix.slice(0, -1) || normalized.startsWith(prefix),
  );
}

function getTrackedFiles() {
  try {
    return execSync('git ls-files', { encoding: 'utf8', cwd: ROOT })
      .split(/\r?\n/)
      .map((s) => s.trim().replace(/\\/g, '/'))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function collectFiles(trackedFiles) {
  const fileSet = new Set();

  for (const f of trackedFiles) {
    if (!isExcludedPath(f)) fileSet.add(f);
  }

  const scanDirs = [
    'app',
    'components',
    'lib',
    'public',
    'supabase',
    'scripts',
    'tests',
    'docs',
    'android/app/src',
    '.agents',
    '.github',
    'eslint-rules',
  ];
  const rootFiles = [
    'AGENTS.md',
    'HANDOFF_SPEC.md',
    '.env.example',
    'next.config.ts',
    'capacitor.config.ts',
    'android/app/build.gradle',
    'android/app/proguard-rules.pro',
    'proxy.ts',
    'eslint.config.mjs',
    'package.json',
  ];

  for (const rf of rootFiles) {
    if (fs.existsSync(path.join(ROOT, rf))) fileSet.add(rf);
  }

  function walk(relDir) {
    const abs = path.join(ROOT, relDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = path.posix.join(relDir, entry.name);
      if (isExcludedPath(childRel) || EXCLUDED_DIR_NAMES.has(entry.name)) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(childRel);
      } else if (entry.isFile()) {
        fileSet.add(childRel);
      }
    }
  }

  for (const d of scanDirs) walk(d);

  return Array.from(fileSet)
    .filter((f) => !isExcludedPath(f))
    .filter((f) => f !== 'package-lock.json')
    .filter((f) => fs.existsSync(path.join(ROOT, f)))
    .sort();
}

function checkTrackedKeystoreFiles(trackedFiles) {
  const keystoreRe = /\.(?:jks|keystore)$/i;
  const propsRe = /(?:^|\/)keystore\.properties$/i;
  for (const rel of trackedFiles) {
    if (keystoreRe.test(rel) || propsRe.test(rel)) {
      addViolation(
        rel,
        1,
        'Signing keystore or keystore.properties must NEVER be tracked in Git (ADR-21)',
      );
    }
  }
}

function checkAndroidManifestPermissions() {
  const rel = 'android/app/src/main/AndroidManifest.xml';
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    addViolation(rel, 1, 'Missing AndroidManifest.xml');
    return;
  }
  const raw = fs.readFileSync(abs, 'utf8');
  const stripped = raw.replace(/<!--[\s\S]*?-->/g, (match) =>
    match.replace(/[^\n]/g, ' '),
  );
  const permTagRe = /<uses-permission(?:-sdk-23)?\b[^>]*>/gi;
  let tagMatch;
  while ((tagMatch = permTagRe.exec(stripped)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = /\bandroid:name\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!nameMatch) continue;
    const fullName = nameMatch[1].trim();
    const normalized = fullName.includes('.')
      ? fullName
      : `android.permission.${fullName}`;
    if (!ALLOWED_ANDROID_PERMISSIONS.has(normalized)) {
      addViolation(
        rel,
        getLineNumber(stripped, tagMatch.index),
        `Disallowed Android permission "${fullName}" violates strict Allowlist policy (only INTERNET & ACCESS_NETWORK_STATE permitted per ADR-21 / §9)`,
      );
    }
  }

  const appTagMatch = /<application\b[^>]*>/i.exec(stripped);
  if (
    !appTagMatch ||
    !/\bandroid:allowBackup\s*=\s*["']false["']/i.test(appTagMatch[0])
  ) {
    addViolation(
      rel,
      appTagMatch ? getLineNumber(stripped, appTagMatch.index) : 1,
      'AndroidManifest.xml <application> must explicitly set android:allowBackup="false" (ADR-21 P2-1)',
    );
  }
}

function checkCapacitorConfigTelemetry() {
  const rel = 'capacitor.config.ts';
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    addViolation(rel, 1, 'Missing capacitor.config.ts');
    return;
  }
  const raw = fs.readFileSync(abs, 'utf8');
  const stripped = raw
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
  const hasEmptyStatsUrl =
    /\bCapacitorUpdater\s*:\s*\{[^}]*\bstatsUrl\s*:\s*(?:''|"")/.test(stripped);
  if (!hasEmptyStatsUrl) {
    addViolation(
      rel,
      1,
      "capacitor.config.ts must explicitly keep statsUrl: '' to disable Capgo telemetry (§9 / ADR-21)",
    );
  }
}

const SECRET_RULES = [
  {
    name: 'Real JWT token detected',
    re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    name: 'Supabase personal access token (sbp_) detected',
    re: /\bsbp_[A-Za-z0-9]{20,}\b/g,
  },
  {
    name: 'Supabase secret key (sb_secret_) detected',
    re: /\bsb_secret_[A-Za-z0-9_-]{16,}\b/g,
  },
  {
    name: 'Supabase publishable key (sb_publishable_) detected',
    re: /\bsb_publishable_[A-Za-z0-9_-]{16,}\b/g,
  },
  {
    name: 'Live secret key (sk_live_) detected',
    re: /\bsk_live_[A-Za-z0-9]{16,}\b/g,
  },
  {
    name: 'Hardcoded SUPABASE_SERVICE_ROLE_KEY assignment detected',
    re: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/g,
  },
  {
    name: 'Real Supabase project URL detected',
    re: /https:\/\/(?!your-project-ref|example|test|placeholder|localhost|\*)[a-z0-9]{15,}\.supabase\.co\b/gi,
  },
  {
    name: 'Personal email address detected in tracked file',
    re: /\b[A-Za-z0-9._%+-]+@(?!example\.|test\.|mirror\.local|users\.noreply\.github\.com|supabase\.co)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
];

const APP_CODE_RULES = [
  {
    name: 'dangerouslySetInnerHTML is forbidden',
    re: /\bdangerouslySetInnerHTML\b/g,
  },
  {
    name: 'eval() is forbidden',
    re: /\beval\s*\(/g,
  },
  {
    name: 'new Function() is forbidden',
    re: /\bnew\s+Function\s*\(/g,
  },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY is forbidden in client/app code',
    re: /\bSUPABASE_SERVICE_ROLE_KEY\b/g,
  },
  {
    name: 'toISOString().slice(0, 10) is forbidden for local dates',
    re: /\.toISOString\(\)\.(?:slice|substring)\(\s*0\s*,\s*10\s*\)/g,
  },
  {
    name: 'toISOString().split("T") is forbidden for local dates',
    re: /\.toISOString\(\)\.split\(\s*['"]T['"]\s*\)/g,
  },
];

const UI_PALETTE_RULES = [
  {
    name: 'Warning red Tailwind classes (text-red-, bg-red-, border-red-) are forbidden by Mirror calm dark palette (§1.2)',
    re: /\b(?:text|bg|border)-red-/gi,
  },
  {
    name: 'Warning red hex colors (#ef4444, #dc2626) are forbidden by Mirror calm dark palette (§1.2)',
    re: /#(?:ef4444|dc2626)\b/gi,
  },
];

const FORBIDDEN_AR_COPY = [
  'متأخر',
  'متقدم',
  'على المسار',
  'ممتاز',
  'تحتاج أن تزيد',
  'شد حيلك',
  'شدّ حيلك',
  'فاشل',
  'فشل',
  'مقصر',
  'كسلان',
  'أحسنت',
];

const FORBIDDEN_EN_COPY = [
  /\blate\b/i,
  /\bbehind\b/i,
  /\bon track\b/i,
  /\bgreat job\b/i,
  /\bgood job\b/i,
  /\bfailed\b/i,
  /\bfailure\b/i,
  /\byou need to\b/i,
  /\btry harder\b/i,
  /\blazy\b/i,
];

function flattenJson(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenJson(v, key, out);
    } else {
      out[key] = v;
    }
  }
  return out;
}

function checkI18nParityAndCopy() {
  const arPath = path.join(ROOT, 'lib/i18n/ar.json');
  const enPath = path.join(ROOT, 'lib/i18n/en.json');
  if (!fs.existsSync(arPath) || !fs.existsSync(enPath)) {
    addViolation('lib/i18n', 1, 'Missing lib/i18n/ar.json or lib/i18n/en.json');
    return;
  }
  const ar = flattenJson(JSON.parse(fs.readFileSync(arPath, 'utf8')));
  const en = flattenJson(JSON.parse(fs.readFileSync(enPath, 'utf8')));

  const arKeys = new Set(Object.keys(ar));
  const enKeys = new Set(Object.keys(en));

  for (const k of arKeys) {
    if (!enKeys.has(k)) {
      addViolation('lib/i18n/en.json', 1, `Missing translation key "${k}" present in ar.json`);
    }
  }
  for (const k of enKeys) {
    if (!arKeys.has(k)) {
      addViolation('lib/i18n/ar.json', 1, `Missing translation key "${k}" present in en.json`);
    }
  }

  for (const [k, val] of Object.entries(ar)) {
    if (typeof val !== 'string' || !val.trim()) {
      addViolation('lib/i18n/ar.json', 1, `Empty translation value for key "${k}"`);
      continue;
    }
    for (const word of FORBIDDEN_AR_COPY) {
      if (val.includes(word)) {
        addViolation(
          'lib/i18n/ar.json',
          1,
          `Forbidden judgmental Arabic phrase "${word}" in key "${k}"`,
        );
      }
    }
  }

  for (const [k, val] of Object.entries(en)) {
    if (typeof val !== 'string' || !val.trim()) {
      addViolation('lib/i18n/en.json', 1, `Empty translation value for key "${k}"`);
      continue;
    }
    for (const re of FORBIDDEN_EN_COPY) {
      if (re.test(val)) {
        addViolation(
          'lib/i18n/en.json',
          1,
          `Forbidden judgmental English phrase ${re} in key "${k}"`,
        );
      }
    }
  }
}

function checkNoMathMinInPointsAndRatio() {
  for (const rel of ['lib/calc/points.ts', 'lib/calc/ratio.ts']) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const content = fs.readFileSync(abs, 'utf8');
    const re = /\bMath\.min\s*\(/g;
    let m;
    while ((m = re.exec(content)) !== null) {
      addViolation(
        rel,
        getLineNumber(content, m.index),
        'Math.min() cap is strictly forbidden in points/ratio calculation paths (§7.2, §7.6)',
      );
    }
  }
}

const trackedFiles = getTrackedFiles();
const files = collectFiles(trackedFiles);
let docsCount = 0;
let textFilesScanned = 0;

checkTrackedKeystoreFiles(trackedFiles);
checkAndroidManifestPermissions();
checkCapacitorConfigTelemetry();

for (const rel of files) {
  if (rel.startsWith('docs/')) docsCount++;
  const ext = path.extname(rel).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) continue;
  const abs = path.join(ROOT, rel);
  const stat = fs.statSync(abs);
  if (stat.size > 2 * 1024 * 1024) continue;
  textFilesScanned++;
  const content = fs.readFileSync(abs, 'utf8');

  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(content)) !== null) {
      addViolation(rel, getLineNumber(content, m.index), rule.name);
    }
  }

  if (
    rel.startsWith('app/') ||
    rel.startsWith('components/') ||
    rel.startsWith('lib/') ||
    rel.startsWith('public/') ||
    rel === 'proxy.ts'
  ) {
    for (const rule of APP_CODE_RULES) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(content)) !== null) {
        addViolation(rel, getLineNumber(content, m.index), rule.name);
      }
    }
  }

  if (rel.startsWith('app/') || rel.startsWith('components/')) {
    for (const rule of UI_PALETTE_RULES) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(content)) !== null) {
        addViolation(rel, getLineNumber(content, m.index), rule.name);
      }
    }
  }

  if (rel === '.env.example' && /SUPABASE_SERVICE_ROLE_KEY/.test(content)) {
    // Allow comment warning lines only; forbid variable assignment
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (!line.trim().startsWith('#') && /SUPABASE_SERVICE_ROLE_KEY/.test(line)) {
        addViolation(
          rel,
          idx + 1,
          'SUPABASE_SERVICE_ROLE_KEY must not be declared in .env.example',
        );
      }
    });
  }
}

checkI18nParityAndCopy();
checkNoMathMinInPointsAndRatio();

if (violations.length > 0) {
  console.error(`security:check FAILED (${violations.length} violation(s)):`);
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log(
  `security:check PASSED — scanned ${textFilesScanned} text files (${docsCount} in docs/), Android manifest/keystore/statsUrl guards clean, i18n parity 100%, 0 violations.`,
);
