import {
  addDays,
  dayOfWeek,
  isIsoDate,
  isValidIanaTimezone,
  localDateInTimezone,
  r2,
  r4,
  weekEndOf,
  type ISODate,
} from '@/lib/calc/date';
import {
  deriveUnitKey,
  durationSecondsFactor,
} from '@/lib/calc/units';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEK_START,
  LOCAL_USER_ID,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
} from '@/lib/data/constants';
import type { BackupTablesPayload } from '@/lib/data/export-import';
import { generateUuid } from '@/lib/data/repositories/base';
import { uuidSchema } from '@/lib/data/validators';
import type {
  ActionExceptionRow,
  ActionGoalLinkRow,
  ActionRow,
  ActionTargetRow,
  AppLocaleCode,
  DayMarkReason,
  DayMarkRow,
  ExceptionReason,
  ExportSnapshotRow,
  GoalChangeRow,
  GoalLinkRow,
  GoalRow,
  GoalStatus,
  GoalWeekSnapshotRow,
  Json,
  LogKind,
  LogRow,
  LogScope,
  LogSource,
  MeasureType,
  NegativeHabitRow,
  NegativeOccurrenceRow,
  NegativeReason,
  PeriodRow,
  ProfileRow,
  RecurrenceType,
  StageItemRow,
  StageStatus,
  TemplateRow,
  TimerSessionRow,
  WeekSnapshotReason,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';

export type V11ParseErrorCode =
  | 'file_too_large'
  | 'invalid_json'
  | 'unsafe_key'
  | 'future_version'
  | 'unsupported_version'
  | 'invalid_field'
  | 'duplicate_id'
  | 'missing_reference'
  | 'too_many_rows'
  | 'overlapping_periods'
  | 'unknown_duration_unit'
  | 'invalid_week_snapshot_key'
  | 'invalid_goal_hierarchy'
  | 'measure_unit_mismatch';

export interface V11SkippedItem {
  kind:
    | 'invalid_goal_link'
    | 'carried_action_flag'
    | 'period_name_key'
    | 'meta_view_state'
    | 'unknown_snapshot_action'
    | 'unknown_snapshot_goal'
    | 'unknown_snapshot_negative';
  path: string;
  label: string;
  reason: string;
}

export interface V11StuckTimerWarning {
  actionId: string;
  actionName: string;
  unit: string;
  logDate: ISODate;
  seconds: number;
  running: boolean;
  assumedFactor: number;
}

export interface V11ComputedSnapshotDeduction {
  weekStart: ISODate;
  deduction: number;
  computedDeduction: boolean;
  filledNegatives: boolean;
}

export interface V11AssumptionRecord {
  code:
    | 'negative_retroactive_weight'
    | 'interval_anchor_from_since'
    | 'defaulted_log_time_noon'
    | 'raised_link_from_date'
    | 'justified_over_rest'
    | 'promoted_orphaned_note'
    | 'generated_uuids'
    | 'empty_unit_defaulted'
    | 'tired_mapped_to_fatigue';
  count: number;
  details: string[];
}

export interface V11SourceActionSummary {
  oldId: string;
  newId: string;
  name: string;
  measureType: MeasureType;
  unit: string;
  unitKey: string | null;
  durationFactor: number;
  sourceRows: ReadonlyArray<{
    id: string;
    date: ISODate;
    qty: number;
    kind: LogKind;
    scope: LogScope | null;
    source: LogSource;
    supersedes: readonly string[];
    voided: boolean;
    seq: number;
    loggedAtIso: string;
  }>;
}

export interface V11SourceCounts {
  periods: number;
  goals: number;
  stage_items: number;
  actions: number;
  action_goal_links: number;
  action_targets: number;
  logs_all: number;
  logs_live: number;
  logs_voided: number;
  logs_corrections: number;
  week_targets: number;
  week_snapshots: number;
  goal_week_snapshots: number;
  day_marks: number;
  action_exceptions: number;
  goal_links: number;
  negative_habits: number;
  negative_occurrences: number;
  templates: number;
  timer_sessions: number;
  goal_changes: number;
}

export interface V11ParsePreview {
  sourceVersion: 10 | 11;
  locale: AppLocaleCode;
  timezone: string;
  weekStart: number;
  firstLogDate: ISODate | null;
  lastLogDate: ISODate | null;
  lastWeekSnapshot: ISODate | null;
  notesCount: number;
  totalRows: number;
  byteSize: number;
  counts: V11SourceCounts;
}

export interface V11ParseSuccess {
  ok: true;
  sourceVersion: 10 | 11;
  sourceSha256: string;
  fingerprint: string;
  byteSize: number;
  tables: BackupTablesPayload;
  preview: V11ParsePreview;
  idMap: Record<string, string>;
  sourceActions: V11SourceActionSummary[];
  orphanedNotesPromoted: ISODate[];
  computedSnapshotDeductions: V11ComputedSnapshotDeduction[];
  stuckTimers: V11StuckTimerWarning[];
  runningTimerActionNames: string[];
  carriedActionNames: string[];
  goalsWithoutActions: string[];
  skippedItems: V11SkippedItem[];
  assumptions: V11AssumptionRecord[];
  migrationMetaNote: string | null;
}

export interface V11ParseFailure {
  ok: false;
  errorCode: V11ParseErrorCode;
  firstInvalidPath: string;
  errorDetail: string;
  byteSize: number;
  unknownDurationUnits?: Array<{ path: string; name: string; unit: string }>;
  overlappingPeriods?: [string, string];
  invalidWeekSnapshotKey?: string;
}

export type V11ParseResult = V11ParseSuccess | V11ParseFailure;

export type V11IdGenerator = (entityKind: string, oldKey: string) => string;

export interface V11ParseOptions {
  userId?: string;
  nowIso?: string;
  fallbackToday?: ISODate;
  idGenerator?: V11IdGenerator;
}

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DAY_MARK_REASONS = new Set<DayMarkReason>([
  'travel',
  'illness',
  'busy',
  'other',
  'none',
]);
const EXCEPTION_REASONS = new Set<ExceptionReason>([
  'travel',
  'illness',
  'busy',
  'other',
]);
const NEGATIVE_REASONS = new Set<NegativeReason>([
  'travel',
  'busy',
  'illness',
  'fatigue',
  'none',
  'other',
]);
const GOAL_STATUSES = new Set<GoalStatus>([
  'active',
  'paused',
  'archived',
  'abandoned',
]);
const MEASURE_TYPES = new Set<MeasureType>(['count', 'duration', 'stages']);
const LOG_SOURCES = new Set<LogSource>(['manual', 'timer', 'migrated']);
const SNAP_REASONS = new Set<WeekSnapshotReason>(['log', 'close', 'test']);
const HTTP_URL_RE = /^https?:\/\//i;
const HH_MM_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function findUnsafeKeyPath(value: unknown, path = ''): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findUnsafeKeyPath(value[i], `${path}[${i}]`);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      const nextPath = path ? `${path}.${key}` : key;
      if (FORBIDDEN_PROTO_KEYS.has(key)) {
        return nextPath;
      }
      const found = findUnsafeKeyPath(obj[key], nextPath);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Deterministic RFC-4122-shaped UUID generator for Level 6 idempotency verification.
 * Produces identical valid UUIDs across repeated runs for the same `(entityKind, oldKey)` pair.
 */
export function createDeterministicIdGenerator(
  seed = 'mirror-v11-deterministic',
): V11IdGenerator {
  const hash32 = (input: string, init: number): number => {
    let h = init >>> 0;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  };

  return (entityKind: string, oldKey: string): string => {
    const key = `${seed}:${entityKind}:${oldKey}`;
    const p1 = hash32(`${key}:1`, 0x811c9dc5);
    const p2 = hash32(`${key}:2`, 0x9e3779b1);
    const p3 = hash32(`${key}:3`, 0x85ebca77);
    const p4 = hash32(`${key}:4`, 0xc2b2ae3d);

    const bytes = new Uint8Array(16);
    const parts = [p1, p2, p3, p4];
    for (let i = 0; i < 4; i++) {
      const v = parts[i] ?? 0;
      bytes[i * 4] = (v >>> 24) & 0xff;
      bytes[i * 4 + 1] = (v >>> 16) & 0xff;
      bytes[i * 4 + 2] = (v >>> 8) & 0xff;
      bytes[i * 4 + 3] = v & 0xff;
    }
    // Set UUID v4 & RFC 4122 variant bits
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  };
}

/** Computes lowercase hex SHA-256 over an arbitrary UTF-8 string. */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes the duplicate-import fingerprint stored in `export_snapshots.note` (§11.5, §4.5 #5).
 * Includes source version (`v10` vs `v11`) so re-importing the same file is rejected while
 * upgrading from `v10` to `v11` is permitted.
 */
export function buildV11ImportFingerprint(input: {
  sourceVersion: 10 | 11;
  actionsCount: number;
  lastLogDate: ISODate | null;
  sourceSha256: string;
}): string {
  return `v11-import:v${input.sourceVersion}:actions=${input.actionsCount}:lastLog=${input.lastLogDate ?? 'none'}:${input.sourceSha256.slice(0, 16)}`;
}

/** Checks whether an `export_snapshots` list already records the exact same import fingerprint. */
export function findDuplicateImportSnapshot(
  snapshots: readonly ExportSnapshotRow[],
  fingerprint: string,
): ExportSnapshotRow | null {
  for (const snap of snapshots) {
    if (snap.note && snap.note.includes(fingerprint)) {
      return snap;
    }
  }
  return null;
}

/**
 * Converts a local `YYYY-MM-DD` date + optional `HH:MM` wall time in an explicit IANA timezone
 * into an ISO UTC timestamp string (`§4.3 د`). Defaults to local 12:00 when `at` is missing.
 */
export function localDateAndTimeToIso(
  date: ISODate,
  rawAt: unknown,
  timeZone: string,
): { iso: string; defaultedToNoon: boolean } {
  if (typeof rawAt === 'number' && Number.isFinite(rawAt) && rawAt > 0) {
    const dt = new Date(rawAt);
    if (!Number.isNaN(dt.getTime())) {
      return { iso: dt.toISOString(), defaultedToNoon: false };
    }
  }

  if (typeof rawAt === 'string') {
    const trimmed = rawAt.trim();
    if (trimmed.includes('T') && !Number.isNaN(Date.parse(trimmed))) {
      return { iso: new Date(trimmed).toISOString(), defaultedToNoon: false };
    }
    const hm = HH_MM_RE.exec(trimmed);
    if (hm) {
      const hour = Number(hm[1]);
      const minute = Number(hm[2]);
      const second = hm[3] ? Number(hm[3]) : 0;
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59) {
        return {
          iso: wallClockToUtcIso(date, hour, minute, second, timeZone),
          defaultedToNoon: false,
        };
      }
    }
  }

  return {
    iso: wallClockToUtcIso(date, 12, 0, 0, timeZone),
    defaultedToNoon: true,
  };
}

function wallClockToUtcIso(
  date: ISODate,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): string {
  const [yStr, mStr, dStr] = date.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const targetLocalUtc = Date.UTC(year, month - 1, day, hour, minute, second);

  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const readFormattedAsUtc = (ms: number): number => {
    const parts = fmt.formatToParts(new Date(ms));
    let fy = year;
    let fm = month;
    let fd = day;
    let fh = 0;
    let fmin = 0;
    let fsec = 0;
    for (const part of parts) {
      if (part.type === 'year') fy = Number(part.value);
      else if (part.type === 'month') fm = Number(part.value);
      else if (part.type === 'day') fd = Number(part.value);
      else if (part.type === 'hour') fh = Number(part.value) % 24;
      else if (part.type === 'minute') fmin = Number(part.value);
      else if (part.type === 'second') fsec = Number(part.value);
    }
    return Date.UTC(fy, fm - 1, fd, fh, fmin, fsec);
  };

  let guess = targetLocalUtc;
  for (let pass = 0; pass < 2; pass++) {
    const observed = readFormattedAsUtc(guess);
    const delta = observed - targetLocalUtc;
    if (delta === 0) break;
    guess -= delta;
  }

  return new Date(guess).toISOString();
}

function coerceTimestamp(
  raw: unknown,
  fallbackIso: string,
  timeZone: string,
): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (isIsoDate(trimmed)) {
      return wallClockToUtcIso(trimmed, 12, 0, 0, timeZone);
    }
    if (trimmed.length >= 10 && !Number.isNaN(Date.parse(trimmed))) {
      return new Date(trimmed).toISOString();
    }
  }
  return fallbackIso;
}

function normalizeUnitAndKey(
  rawUnit: unknown,
  measureType: MeasureType,
  locale: AppLocaleCode,
): { unit: string; unitKey: string | null; wasDefaulted: boolean } {
  const trimmed = typeof rawUnit === 'string' ? rawUnit.trim() : '';
  if (!trimmed) {
    if (measureType === 'stages') {
      const unit = locale === 'en' ? 'stage' : 'مرحلة';
      return { unit, unitKey: 'u_stage', wasDefaulted: true };
    }
    const unit = locale === 'en' ? 'time' : 'مرة';
    return { unit, unitKey: 'u_time', wasDefaulted: true };
  }
  return {
    unit: trimmed,
    unitKey: deriveUnitKey(trimmed),
    wasDefaulted: false,
  };
}

function readFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function fail(
  errorCode: V11ParseErrorCode,
  firstInvalidPath: string,
  errorDetail: string,
  byteSize: number,
  extra?: Partial<V11ParseFailure>,
): V11ParseFailure {
  return {
    ok: false,
    errorCode,
    firstInvalidPath,
    errorDetail,
    byteSize,
    ...extra,
  };
}

/**
 * Full validated parser and canonical converter for legacy `v10` / `v11` JSON exports
 * (`§11.5`, `handoff §4.1–§4.5`, `ADR-02`, `ADR-05 #5`, `ADR-06`, `ADR-12`, `ADR-14 #1`).
 */
export async function parseV11Json(
  rawText: string,
  options?: V11ParseOptions,
): Promise<V11ParseResult> {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_IMPORT_BYTES) {
    return fail('file_too_large', 'file', 'File exceeds 10 MB limit', byteSize);
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch (err) {
    return fail(
      'invalid_json',
      'root',
      err instanceof Error ? err.message : 'Invalid JSON syntax',
      byteSize,
    );
  }

  const unsafePath = findUnsafeKeyPath(parsedRaw);
  if (unsafePath) {
    return fail(
      'unsafe_key',
      unsafePath,
      `Forbidden prototype key at ${unsafePath}`,
      byteSize,
    );
  }

  if (!isPlainObject(parsedRaw)) {
    return fail('invalid_field', 'root', 'Root JSON value must be an object', byteSize);
  }

  const rawVersion = parsedRaw.v;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion)) {
    return fail('unsupported_version', 'v', 'Missing or invalid numeric schema version `v`', byteSize);
  }
  if (rawVersion > 11) {
    return fail('future_version', 'v', `Source version v${rawVersion} is newer than supported v11`, byteSize);
  }
  if (rawVersion !== 10 && rawVersion !== 11) {
    return fail('unsupported_version', 'v', `Unsupported source version v${rawVersion}; expected v10 or v11`, byteSize);
  }
  const sourceVersion: 10 | 11 = rawVersion;

  if (!Array.isArray(parsedRaw.goals)) {
    return fail('invalid_field', 'goals', '`goals` must be an array', byteSize);
  }
  if (!Array.isArray(parsedRaw.actions)) {
    return fail('invalid_field', 'actions', '`actions` must be an array', byteSize);
  }

  const userId = options?.userId ?? LOCAL_USER_ID;
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const makeId: V11IdGenerator =
    options?.idGenerator ?? (() => generateUuid());

  const idMap: Record<string, string> = {};
  const generatedIdList: string[] = [];

  const mapOrGenerateId = (entityKind: string, rawId: unknown, fallbackKey: string): string => {
    const str = typeof rawId === 'string' ? rawId.trim() : '';
    if (str && uuidSchema.safeParse(str).success) {
      return str;
    }
    const key = str || fallbackKey;
    const mapKey = `${entityKind}:${key}`;
    const existing = idMap[mapKey];
    if (existing) return existing;
    const created = makeId(entityKind, key);
    idMap[mapKey] = created;
    if (str) {
      idMap[str] = created;
      generatedIdList.push(`${str} -> ${created}`);
    }
    return created;
  };

  // Profile / settings (§4.3 أ)
  const locale: AppLocaleCode = parsedRaw.lang === 'en' ? 'en' : 'ar';
  const rawTz =
    typeof parsedRaw.tz === 'string' && parsedRaw.tz.trim().length > 0
      ? parsedRaw.tz.trim()
      : DEFAULT_TIMEZONE;
  if (!isValidIanaTimezone(rawTz)) {
    return fail('invalid_field', 'tz', `Invalid IANA timezone: ${rawTz}`, byteSize);
  }
  const timezone = rawTz;

  const rawWeekStart = parsedRaw.weekStart;
  const weekStart =
    rawWeekStart === undefined || rawWeekStart === null
      ? DEFAULT_WEEK_START
      : readFiniteNumber(rawWeekStart);
  if (weekStart === null || !Number.isInteger(weekStart) || weekStart < 0 || weekStart > 6) {
    return fail('invalid_field', 'weekStart', '`weekStart` must be an integer 0..6', byteSize);
  }

  const rawRestDow = parsedRaw.restDow;
  let restWeekday: number | null = null;
  if (rawRestDow !== undefined && rawRestDow !== null && rawRestDow !== '') {
    const parsedRest = readFiniteNumber(rawRestDow);
    if (parsedRest === null || !Number.isInteger(parsedRest) || parsedRest < 0 || parsedRest > 6) {
      return fail('invalid_field', 'restDow', '`restDow` must be an integer 0..6 or null', byteSize);
    }
    restWeekday = parsedRest;
  }

  const meta = isPlainObject(parsedRaw.meta) ? parsedRaw.meta : {};
  const createdAtDate: ISODate =
    typeof parsedRaw.createdAt === 'string' && isIsoDate(parsedRaw.createdAt.trim())
      ? parsedRaw.createdAt.trim()
      : options?.fallbackToday ?? localDateInTimezone(new Date(nowIso), timezone);
  const createdAtIso = wallClockToUtcIso(createdAtDate, 12, 0, 0, timezone);

  const skippedItems: V11SkippedItem[] = [];
  const stuckTimers: V11StuckTimerWarning[] = [];
  const runningTimerActionNames: string[] = [];
  const carriedActionNames: string[] = [];
  const orphanedNotesPromoted: ISODate[] = [];
  const computedSnapshotDeductions: V11ComputedSnapshotDeduction[] = [];
  const raisedLinkDates: string[] = [];
  const intervalAnchorActions: string[] = [];
  const justifiedOverRestDates: string[] = [];
  const emptyUnitDefaults: string[] = [];
  const tiredToFatigueDates: string[] = [];
  let defaultedLogTimeCount = 0;

  if (meta.lastTab !== undefined && meta.lastTab !== null) {
    skippedItems.push({
      kind: 'meta_view_state',
      path: 'meta.lastTab',
      label: 'meta.lastTab',
      reason: 'Transient UI state',
    });
  }
  if (meta.lastDay !== undefined && meta.lastDay !== null) {
    skippedItems.push({
      kind: 'meta_view_state',
      path: 'meta.lastDay',
      label: 'meta.lastDay',
      reason: 'Transient UI state',
    });
  }
  if (meta.corrupt !== undefined && meta.corrupt !== null) {
    skippedItems.push({
      kind: 'meta_view_state',
      path: 'meta.corrupt',
      label: 'meta.corrupt',
      reason: 'Legacy diagnostic flag',
    });
  }

  const profileRow: ProfileRow = {
    id: userId,
    locale,
    timezone,
    week_start: weekStart,
    rest_weekday: restWeekday,
    show_rate: typeof meta.showRate === 'boolean' ? meta.showRate : true,
    schema_version: CURRENT_SCHEMA_VERSION,
    onboarded_at: createdAtIso,
    last_export_at:
      meta.lastExportAt !== undefined && meta.lastExportAt !== null && meta.lastExportAt !== ''
        ? coerceTimestamp(meta.lastExportAt, nowIso, timezone)
        : null,
    export_reminder:
      typeof meta.exportReminder === 'boolean' ? meta.exportReminder : true,
    created_at: createdAtIso,
    updated_at: nowIso,
    server_updated_at: nowIso,
    sync_seq: 0,
  };

  // 1. Periods (§4.3 ب) + Overlap check
  const rawPeriods = parsedRaw.periods ?? [];
  if (!Array.isArray(rawPeriods)) {
    return fail('invalid_field', 'periods', '`periods` must be an array', byteSize);
  }
  const periodOldToNew = new Map<string, string>();
  const periodPendingMainGoal = new Map<string, string>();
  const periods: PeriodRow[] = [];

  for (let i = 0; i < rawPeriods.length; i++) {
    const p = rawPeriods[i];
    if (!isPlainObject(p)) {
      return fail('invalid_field', `periods[${i}]`, 'Period entry must be an object', byteSize);
    }
    const oldId = typeof p.id === 'string' ? p.id.trim() : '';
    if (!oldId) {
      return fail('invalid_field', `periods[${i}].id`, 'Period `id` is required', byteSize);
    }
    if (periodOldToNew.has(oldId)) {
      return fail('duplicate_id', `periods[${i}].id`, `Duplicate period id: ${oldId}`, byteSize);
    }
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!name || name.length > 80) {
      return fail('invalid_field', `periods[${i}].name`, 'Period `name` must be 1..80 characters', byteSize);
    }
    const start = typeof p.start === 'string' ? p.start.trim() : '';
    if (!isIsoDate(start)) {
      return fail('invalid_field', `periods[${i}].start`, 'Period `start` must be YYYY-MM-DD', byteSize);
    }
    const end = typeof p.end === 'string' ? p.end.trim() : '';
    if (!isIsoDate(end) || end <= start) {
      return fail('invalid_field', `periods[${i}].end`, 'Period `end` must be YYYY-MM-DD after `start`', byteSize);
    }
    const note =
      typeof p.title === 'string' && p.title.trim().length > 0
        ? p.title.trim()
        : null;
    if (note && note.length > 120) {
      return fail('invalid_field', `periods[${i}].title`, 'Period `title` exceeds 120 characters', byteSize);
    }
    if (typeof p.nameKey === 'string' && p.nameKey.trim().length > 0) {
      skippedItems.push({
        kind: 'period_name_key',
        path: `periods[${i}].nameKey`,
        label: name,
        reason: `Ignored translation key "${p.nameKey}" (display name preserved verbatim)`,
      });
    }

    const newId = mapOrGenerateId('period', oldId, `period-${i}`);
    periodOldToNew.set(oldId, newId);

    if (typeof p.mainGoalId === 'string' && p.mainGoalId.trim().length > 0) {
      periodPendingMainGoal.set(newId, p.mainGoalId.trim());
    }

    periods.push({
      id: newId,
      user_id: userId,
      name,
      starts_on: start,
      ends_on: end,
      sort_order: i,
      note,
      main_goal_id: null,
      is_archived: Boolean(p.archived),
      created_at: createdAtIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    });
  }

  // Inclusive daterange '[]' overlap check matching 0001_schema.sql periods_no_overlap
  for (let i = 0; i < periods.length; i++) {
    const a = periods[i]!;
    for (let j = i + 1; j < periods.length; j++) {
      const b = periods[j]!;
      if (a.starts_on <= b.ends_on && b.starts_on <= a.ends_on) {
        return fail(
          'overlapping_periods',
          `periods[${j}]`,
          `Overlapping periods: "${a.name}" (${a.starts_on}..${a.ends_on}) and "${b.name}" (${b.starts_on}..${b.ends_on})`,
          byteSize,
          { overlappingPeriods: [a.name, b.name] },
        );
      }
    }
  }

  // 2. Goals, Stages, Goal Links, Goal Changes (§4.3 ب)
  const rawGoals = parsedRaw.goals;
  const goalOldToNew = new Map<string, string>();
  const goalDurationFactorByNewId = new Map<string, number>();
  const goalByNewId = new Map<string, GoalRow>();
  const stageOldToNew = new Map<string, string>();

  // Pre-pass: check goal IDs & allocate UUIDs so parent references can resolve in any order
  const rawGoalMeta: Array<{
    index: number;
    raw: Record<string, unknown>;
    oldId: string;
    newId: string;
    parentOldId: string | null;
  }> = [];

  for (let i = 0; i < rawGoals.length; i++) {
    const g = rawGoals[i];
    if (!isPlainObject(g)) {
      return fail('invalid_field', `goals[${i}]`, 'Goal entry must be an object', byteSize);
    }
    const oldId = typeof g.id === 'string' ? g.id.trim() : '';
    if (!oldId) {
      return fail('invalid_field', `goals[${i}].id`, 'Goal `id` is required', byteSize);
    }
    if (goalOldToNew.has(oldId)) {
      return fail('duplicate_id', `goals[${i}].id`, `Duplicate goal id: ${oldId}`, byteSize);
    }
    const newId = mapOrGenerateId('goal', oldId, `goal-${i}`);
    goalOldToNew.set(oldId, newId);
    const parentOldId =
      typeof g.parentId === 'string' && g.parentId.trim().length > 0
        ? g.parentId.trim()
        : null;
    rawGoalMeta.push({ index: i, raw: g, oldId, newId, parentOldId });
  }

  // Validate goal hierarchy (max depth 2, no cycles, parent exists)
  const parentOldByOld = new Map<string, string | null>();
  for (const item of rawGoalMeta) {
    if (item.parentOldId === item.oldId) {
      return fail(
        'invalid_goal_hierarchy',
        `goals[${item.index}].parentId`,
        'Goal cannot be its own parent',
        byteSize,
      );
    }
    if (item.parentOldId !== null && !goalOldToNew.has(item.parentOldId)) {
      return fail(
        'missing_reference',
        `goals[${item.index}].parentId`,
        `Referenced parent goal "${item.parentOldId}" does not exist`,
        byteSize,
      );
    }
    parentOldByOld.set(item.oldId, item.parentOldId);
  }
  for (const item of rawGoalMeta) {
    if (item.parentOldId !== null) {
      const grandParent = parentOldByOld.get(item.parentOldId) ?? null;
      if (grandParent !== null) {
        return fail(
          'invalid_goal_hierarchy',
          `goals[${item.index}].parentId`,
          'Goal hierarchy depth cannot exceed 2 levels',
          byteSize,
        );
      }
    }
  }

  const goals: GoalRow[] = [];
  const stageItems: StageItemRow[] = [];
  const goalLinks: GoalLinkRow[] = [];
  const goalChanges: GoalChangeRow[] = [];
  const unknownDurationUnits: Array<{ path: string; name: string; unit: string }> = [];

  // Process parents before children
  const orderedGoalMeta = [...rawGoalMeta].sort((a, b) => {
    const da = a.parentOldId === null ? 0 : 1;
    const db = b.parentOldId === null ? 0 : 1;
    if (da !== db) return da - db;
    return a.index - b.index;
  });

  for (const item of orderedGoalMeta) {
    const i = item.index;
    const g = item.raw;
    const name = typeof g.name === 'string' ? g.name.trim() : '';
    if (!name || name.length > 120) {
      return fail('invalid_field', `goals[${i}].name`, 'Goal `name` must be 1..120 characters', byteSize);
    }

    const metric = typeof g.metric === 'string' ? g.metric.trim() : '';
    if (!MEASURE_TYPES.has(metric as MeasureType)) {
      return fail('invalid_field', `goals[${i}].metric`, 'Goal `metric` must be count, duration, or stages', byteSize);
    }
    const measureType = metric as MeasureType;

    const { unit, unitKey, wasDefaulted } = normalizeUnitAndKey(g.unit, measureType, locale);
    if (unit.length > 24) {
      return fail('invalid_field', `goals[${i}].unit`, 'Goal `unit` exceeds 24 characters', byteSize);
    }
    if (wasDefaulted) {
      emptyUnitDefaults.push(`goal:${name} -> ${unit}`);
    }

    let durationFactor = 1;
    if (measureType === 'duration') {
      const f = durationSecondsFactor(unitKey, unit);
      if (f === null) {
        unknownDurationUnits.push({
          path: `goals[${i}].unit`,
          name,
          unit,
        });
        return fail(
          'unknown_duration_unit',
          `goals[${i}].unit`,
          `Unknown duration unit "${unit}" on goal "${name}"; only hours (u_hour) and minutes (u_minute) have a defined conversion factor`,
          byteSize,
          { unknownDurationUnits },
        );
      }
      durationFactor = f;
    }

    // Period ref
    let periodId: string | null = null;
    if (typeof g.periodId === 'string' && g.periodId.trim().length > 0) {
      const mapped = periodOldToNew.get(g.periodId.trim());
      if (!mapped) {
        return fail(
          'missing_reference',
          `goals[${i}].periodId`,
          `Referenced period "${g.periodId}" does not exist`,
          byteSize,
        );
      }
      periodId = mapped;
    }

    const parentGoalId =
      item.parentOldId !== null ? (goalOldToNew.get(item.parentOldId) ?? null) : null;

    const goalCreatedIso = coerceTimestamp(g.createdAt, createdAtIso, timezone);
    const goalUpdatedIso = coerceTimestamp(g.updatedAt, nowIso, timezone);

    const rawState = typeof g.state === 'string' ? g.state.trim() : 'active';
    const status: GoalStatus = GOAL_STATUSES.has(rawState as GoalStatus)
      ? (rawState as GoalStatus)
      : 'active';

    const rawDeadline = typeof g.deadline === 'string' ? g.deadline.trim() : '';
    let deadline: ISODate | null = null;
    if (rawDeadline) {
      if (!isIsoDate(rawDeadline)) {
        return fail('invalid_field', `goals[${i}].deadline`, 'Goal `deadline` must be YYYY-MM-DD', byteSize);
      }
      deadline = rawDeadline;
    }

    const rawPausedFrom = typeof g.pausedFrom === 'string' ? g.pausedFrom.trim() : '';
    const rawPausedUntil = typeof g.pausedUntil === 'string' ? g.pausedUntil.trim() : '';
    const pausedFrom = rawPausedFrom && isIsoDate(rawPausedFrom) ? rawPausedFrom : null;
    const pausedUntil =
      pausedFrom && rawPausedUntil && isIsoDate(rawPausedUntil) && rawPausedUntil >= pausedFrom
        ? rawPausedUntil
        : null;

    const note =
      typeof g.note === 'string' && g.note.trim().length > 0
        ? g.note.trim()
        : null;
    if (note && note.length > 500) {
      return fail('invalid_field', `goals[${i}].note`, 'Goal `note` exceeds 500 characters', byteSize);
    }

    // Stages (§4.3 ب, ADR-01)
    const rawStages = g.stages ?? [];
    if (!Array.isArray(rawStages)) {
      return fail('invalid_field', `goals[${i}].stages`, 'Goal `stages` must be an array', byteSize);
    }
    let calculableStagesCount = 0;
    const seenStageIds = new Set<string>();
    for (let sIdx = 0; sIdx < rawStages.length; sIdx++) {
      const st = rawStages[sIdx];
      if (!isPlainObject(st)) {
        return fail('invalid_field', `goals[${i}].stages[${sIdx}]`, 'Stage entry must be an object', byteSize);
      }
      const stName = typeof st.name === 'string' ? st.name.trim() : '';
      if (!stName || stName.length > 120) {
        return fail('invalid_field', `goals[${i}].stages[${sIdx}].name`, 'Stage `name` must be 1..120 characters', byteSize);
      }
      const rawStId = typeof st.id === 'string' ? st.id.trim() : '';
      if (rawStId && seenStageIds.has(rawStId)) {
        return fail('duplicate_id', `goals[${i}].stages[${sIdx}].id`, `Duplicate stage id: ${rawStId}`, byteSize);
      }
      if (rawStId) seenStageIds.add(rawStId);

      const stNewId = mapOrGenerateId('stage', rawStId || null, `stage-${item.oldId}-${sIdx}`);
      if (rawStId) {
        stageOldToNew.set(rawStId, stNewId);
      }

      const rawAt = typeof st.at === 'string' ? st.at.trim() : '';
      const completedOn = rawAt && isIsoDate(rawAt) ? rawAt : null;
      const isCancelled = Boolean(st.cancelled || st.off);
      const rawCancelledAt =
        typeof st.cancelledAt === 'string' && isIsoDate(st.cancelledAt.trim())
          ? st.cancelledAt.trim()
          : null;
      const rawDue =
        typeof st.due === 'string' && isIsoDate(st.due.trim())
          ? st.due.trim()
          : null;

      let stStatus: StageStatus = 'active';
      let cancelledOn: ISODate | null = null;
      if (isCancelled) {
        stStatus = 'cancelled';
        cancelledOn = rawCancelledAt ?? completedOn ?? createdAtDate;
      } else if (completedOn !== null) {
        stStatus = 'done';
      }

      if (
        stStatus === 'active' ||
        stStatus === 'done' ||
        (stStatus === 'cancelled' && completedOn !== null)
      ) {
        calculableStagesCount++;
      }

      stageItems.push({
        id: stNewId,
        user_id: userId,
        goal_id: item.newId,
        name: stName,
        position: sIdx,
        due_on: rawDue,
        status: stStatus,
        completed_on: completedOn,
        cancelled_on: cancelledOn,
        created_at: goalCreatedIso,
        updated_at: goalUpdatedIso,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }

    // Total target
    let totalTarget: number;
    if (measureType === 'stages') {
      totalTarget = calculableStagesCount;
    } else {
      const rawTotal = readFiniteNumber(g.total);
      if (rawTotal === null || rawTotal <= 0) {
        return fail('invalid_field', `goals[${i}].total`, 'Goal `total` must be a positive number', byteSize);
      }
      totalTarget = r4(rawTotal * durationFactor);
    }

    // Goal links (§4.3 ب — skip invalid URLs and report)
    const rawLinks = g.links ?? [];
    if (!Array.isArray(rawLinks)) {
      return fail('invalid_field', `goals[${i}].links`, 'Goal `links` must be an array', byteSize);
    }
    let validLinkPos = 0;
    for (let lIdx = 0; lIdx < rawLinks.length; lIdx++) {
      const lnk = rawLinks[lIdx];
      if (!isPlainObject(lnk)) {
        skippedItems.push({
          kind: 'invalid_goal_link',
          path: `goals[${i}].links[${lIdx}]`,
          label: name,
          reason: 'Malformed link entry',
        });
        continue;
      }
      const url = typeof lnk.url === 'string' ? lnk.url.trim() : '';
      if (!HTTP_URL_RE.test(url)) {
        skippedItems.push({
          kind: 'invalid_goal_link',
          path: `goals[${i}].links[${lIdx}].url`,
          label: `${name}: ${url || '(empty)'}`,
          reason: 'URL does not start with http:// or https://',
        });
        continue;
      }
      const rawLabel = typeof lnk.label === 'string' ? lnk.label.trim() : '';
      const label = (rawLabel || url).slice(0, 80);
      goalLinks.push({
        id: makeId('goal_link', `${item.oldId}:${lIdx}`),
        user_id: userId,
        goal_id: item.newId,
        label,
        url,
        position: validLinkPos++,
        created_at: goalCreatedIso,
        updated_at: goalUpdatedIso,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }

    // Goal change history (§4.3 ب)
    const rawHist = g.hist ?? [];
    let histHasShift = false;
    let histHasCreated = false;
    if (Array.isArray(rawHist)) {
      for (let hIdx = 0; hIdx < rawHist.length; hIdx++) {
        const h = rawHist[hIdx];
        if (!isPlainObject(h)) continue;
        const field =
          typeof h.type === 'string' && h.type.trim().length > 0
            ? h.type.trim().slice(0, 80)
            : 'change';
        if (field === 'deadline_shifted' || field === 'pause_shift') {
          histHasShift = true;
        }
        if (field === 'created') {
          histHasCreated = true;
        }
        const changedAt = coerceTimestamp(h.at, goalCreatedIso, timezone);
        const oldVal =
          h.from !== undefined && h.from !== null ? String(h.from) : null;
        const baseNew =
          h.to !== undefined && h.to !== null ? String(h.to) : null;
        const extraStr =
          typeof h.extra === 'string' && h.extra.trim().length > 0
            ? h.extra.trim()
            : null;
        const newVal =
          baseNew && extraStr
            ? `${baseNew} (${extraStr})`
            : baseNew ?? extraStr;

        goalChanges.push({
          id: makeId('goal_change', `${item.oldId}:${hIdx}`),
          user_id: userId,
          goal_id: item.newId,
          field,
          old_value: oldVal,
          new_value: newVal,
          changed_at: changedAt,
          created_at: changedAt,
          server_updated_at: nowIso,
          sync_seq: 0,
        });
      }
    }

    if (!histHasCreated) {
      goalChanges.push({
        id: makeId('goal_change', `${item.oldId}:created`),
        user_id: userId,
        goal_id: item.newId,
        field: 'created',
        old_value: null,
        new_value: String(totalTarget),
        changed_at: goalCreatedIso,
        created_at: goalCreatedIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }

    const goalRow: GoalRow = {
      id: item.newId,
      user_id: userId,
      period_id: periodId,
      parent_goal_id: parentGoalId,
      name,
      note,
      measure_type: measureType,
      unit,
      total_target: totalTarget,
      deadline,
      status,
      paused_from: pausedFrom,
      paused_until: pausedUntil,
      deadline_shifted: Boolean(g.deadlineShifted) || histHasShift,
      is_favorite: Boolean(g.fav),
      unit_key: unitKey,
      sort_order: i,
      created_at: goalCreatedIso,
      updated_at: goalUpdatedIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    goals.push(goalRow);
    goalByNewId.set(item.newId, goalRow);
    goalDurationFactorByNewId.set(item.newId, durationFactor);
  }

  // Restore periods.main_goal_id after goals are mapped
  for (const p of periods) {
    const pendingOldGoal = periodPendingMainGoal.get(p.id);
    if (pendingOldGoal) {
      const mapped = goalOldToNew.get(pendingOldGoal) ?? null;
      p.main_goal_id = mapped;
    }
  }

  // 3. Pre-scan rows to validate action references & find earliest live log per action
  const rawRows = parsedRaw.rows ?? [];
  if (!Array.isArray(rawRows)) {
    return fail('invalid_field', 'rows', '`rows` must be an array', byteSize);
  }

  const actionOldToNew = new Map<string, string>();
  const rawActions = parsedRaw.actions;
  for (let i = 0; i < rawActions.length; i++) {
    const a = rawActions[i];
    if (!isPlainObject(a)) {
      return fail('invalid_field', `actions[${i}]`, 'Action entry must be an object', byteSize);
    }
    const oldId = typeof a.id === 'string' ? a.id.trim() : '';
    if (!oldId) {
      return fail('invalid_field', `actions[${i}].id`, 'Action `id` is required', byteSize);
    }
    if (actionOldToNew.has(oldId)) {
      return fail('duplicate_id', `actions[${i}].id`, `Duplicate action id: ${oldId}`, byteSize);
    }
    actionOldToNew.set(oldId, mapOrGenerateId('action', oldId, `action-${i}`));
  }

  const firstLiveLogByOldAction = new Map<string, ISODate>();
  const logOldToNew = new Map<string, string>();
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    if (!isPlainObject(r)) {
      return fail('invalid_field', `rows[${i}]`, 'Row entry must be an object', byteSize);
    }
    const rowOldId = typeof r.id === 'string' ? r.id.trim() : '';
    if (!rowOldId) {
      return fail('invalid_field', `rows[${i}].id`, 'Row `id` is required', byteSize);
    }
    if (logOldToNew.has(rowOldId)) {
      return fail('duplicate_id', `rows[${i}].id`, `Duplicate row id: ${rowOldId}`, byteSize);
    }
    logOldToNew.set(rowOldId, mapOrGenerateId('log', rowOldId, `log-${i}`));

    const aOldId = typeof r.actionId === 'string' ? r.actionId.trim() : '';
    if (!aOldId || !actionOldToNew.has(aOldId)) {
      return fail(
        'missing_reference',
        `rows[${i}].actionId`,
        `Row references missing actionId "${aOldId}"`,
        byteSize,
      );
    }
    const logDate = typeof r.date === 'string' ? r.date.trim() : '';
    if (!isIsoDate(logDate)) {
      return fail('invalid_field', `rows[${i}].date`, 'Row `date` must be YYYY-MM-DD', byteSize);
    }
    if (!r.voided) {
      const prev = firstLiveLogByOldAction.get(aOldId);
      if (!prev || logDate < prev) {
        firstLiveLogByOldAction.set(aOldId, logDate);
      }
    }
  }

  // 4. Actions, Action Targets, Action Goal Links (§4.3 ج)
  const actions: ActionRow[] = [];
  const actionTargets: ActionTargetRow[] = [];
  const actionGoalLinks: ActionGoalLinkRow[] = [];
  const actionInfoByOldId = new Map<
    string,
    {
      row: ActionRow;
      durationFactor: number;
      sourceRows: V11SourceActionSummary['sourceRows'][number][];
    }
  >();

  for (let i = 0; i < rawActions.length; i++) {
    const a = rawActions[i] as Record<string, unknown>;
    const oldId = (a.id as string).trim();
    const newId = actionOldToNew.get(oldId)!;

    const name = typeof a.name === 'string' ? a.name.trim() : '';
    if (!name || name.length > 100) {
      return fail('invalid_field', `actions[${i}].name`, 'Action `name` must be 1..100 characters', byteSize);
    }

    let linkedGoal: GoalRow | null = null;
    if (typeof a.goalId === 'string' && a.goalId.trim().length > 0) {
      const mappedGoalId = goalOldToNew.get(a.goalId.trim());
      if (!mappedGoalId) {
        return fail(
          'missing_reference',
          `actions[${i}].goalId`,
          `Action references missing goalId "${a.goalId}"`,
          byteSize,
        );
      }
      linkedGoal = goalByNewId.get(mappedGoalId) ?? null;
    }

    // Determine measureType: explicit `metric` or inherit from linkedGoal or infer from unit
    let measureType: MeasureType;
    if (typeof a.metric === 'string' && a.metric.trim().length > 0) {
      const m = a.metric.trim();
      if (!MEASURE_TYPES.has(m as MeasureType)) {
        return fail('invalid_field', `actions[${i}].metric`, 'Invalid action `metric`', byteSize);
      }
      measureType = m as MeasureType;
    } else if (linkedGoal) {
      measureType = linkedGoal.measure_type;
    } else {
      const inferredUnitKey =
        typeof a.unit === 'string' ? deriveUnitKey(a.unit) : null;
      measureType =
        inferredUnitKey === 'u_hour' || inferredUnitKey === 'u_minute'
          ? 'duration'
          : 'count';
    }

    const rawUnitVal =
      typeof a.unit === 'string' && a.unit.trim().length > 0
        ? a.unit
        : linkedGoal
          ? linkedGoal.unit
          : '';
    const { unit, unitKey, wasDefaulted } = normalizeUnitAndKey(
      rawUnitVal,
      measureType,
      locale,
    );
    if (unit.length > 24) {
      return fail('invalid_field', `actions[${i}].unit`, 'Action `unit` exceeds 24 characters', byteSize);
    }
    if (wasDefaulted) {
      emptyUnitDefaults.push(`action:${name} -> ${unit}`);
    }

    if (
      linkedGoal &&
      (linkedGoal.measure_type !== measureType ||
        linkedGoal.unit.trim() !== unit.trim())
    ) {
      return fail(
        'measure_unit_mismatch',
        `actions[${i}].unit`,
        `Action "${name}" (${measureType}/${unit}) does not match linked goal "${linkedGoal.name}" (${linkedGoal.measure_type}/${linkedGoal.unit})`,
        byteSize,
      );
    }

    let durationFactor = 1;
    if (measureType === 'duration') {
      const f = durationSecondsFactor(unitKey, unit);
      if (f === null) {
        unknownDurationUnits.push({
          path: `actions[${i}].unit`,
          name,
          unit,
        });
        return fail(
          'unknown_duration_unit',
          `actions[${i}].unit`,
          `Unknown duration unit "${unit}" on action "${name}"; only hours (u_hour) and minutes (u_minute) are supported for duration`,
          byteSize,
          { unknownDurationUnits },
        );
      }
      durationFactor = f;
    }

    const firstLog = firstLiveLogByOldAction.get(oldId) ?? null;
    const rawSince = typeof a.since === 'string' ? a.since.trim() : '';
    const startsOn: ISODate = isIsoDate(rawSince)
      ? rawSince
      : firstLog ?? createdAtDate;

    // Recurrence (§4.3 ج)
    const rawRepeat = isPlainObject(a.repeat) ? a.repeat : { type: 'daily' };
    const repType =
      typeof rawRepeat.type === 'string' ? rawRepeat.type.trim() : 'daily';

    let recurrence: RecurrenceType = 'daily';
    let daysOfWeek: number[] | null = null;
    let timesPerWeek: number | null = null;
    let intervalDays: number | null = null;
    let intervalAnchor: ISODate | null = null;

    if (repType === 'daily') {
      recurrence = 'daily';
    } else if (repType === 'weekly') {
      const n = readFiniteNumber(rawRepeat.n);
      if (n === null || !Number.isInteger(n) || n < 1 || n > 7) {
        return fail('invalid_field', `actions[${i}].repeat.n`, '`repeat.n` must be an integer 1..7', byteSize);
      }
      recurrence = 'weekly_count';
      timesPerWeek = n;
    } else if (repType === 'days') {
      const rawDays = rawRepeat.days;
      if (!Array.isArray(rawDays) || rawDays.length === 0) {
        return fail('invalid_field', `actions[${i}].repeat.days`, '`repeat.days` must be a non-empty array', byteSize);
      }
      const uniqueDays = new Set<number>();
      for (const d of rawDays) {
        const num = readFiniteNumber(d);
        if (num === null || !Number.isInteger(num) || num < 0 || num > 6) {
          return fail('invalid_field', `actions[${i}].repeat.days`, 'Each day in `repeat.days` must be 0..6', byteSize);
        }
        uniqueDays.add(num);
      }
      recurrence = 'specific_days';
      daysOfWeek = Array.from(uniqueDays).sort((x, y) => x - y);
    } else if (repType === 'interval') {
      const every = readFiniteNumber(rawRepeat.every);
      if (every === null || !Number.isInteger(every) || every < 2 || every > 365) {
        return fail('invalid_field', `actions[${i}].repeat.every`, '`repeat.every` must be an integer 2..365', byteSize);
      }
      recurrence = 'interval_days';
      intervalDays = every;
      intervalAnchor = startsOn;
      intervalAnchorActions.push(`${name} (${startsOn})`);
    } else {
      return fail('invalid_field', `actions[${i}].repeat.type`, `Unknown repeat type: ${repType}`, byteSize);
    }

    const rawStep = a.step !== undefined && a.step !== null ? readFiniteNumber(a.step) : 1;
    if (rawStep === null || rawStep <= 0) {
      return fail('invalid_field', `actions[${i}].step`, 'Action `step` must be positive', byteSize);
    }
    const inputStep = r4(rawStep * durationFactor);

    const rawOrder = readFiniteNumber(a.order);
    const sortOrder =
      rawOrder !== null && Number.isInteger(rawOrder) ? rawOrder : i;

    const rawStalledAck =
      typeof a.stalledAck === 'string' && isIsoDate(a.stalledAck.trim())
        ? a.stalledAck.trim()
        : null;

    if (a.carried) {
      carriedActionNames.push(name);
      skippedItems.push({
        kind: 'carried_action_flag',
        path: `actions[${i}].carried`,
        label: name,
        reason: 'Legacy migration carry flag noted and ignored',
      });
    }

    const actionRow: ActionRow = {
      id: newId,
      user_id: userId,
      goal_id: linkedGoal ? linkedGoal.id : null,
      measure_type: measureType,
      unit,
      name,
      recurrence,
      days_of_week: daysOfWeek,
      times_per_week: timesPerWeek,
      interval_days: intervalDays,
      interval_anchor: intervalAnchor,
      starts_on: startsOn,
      input_step: inputStep,
      is_paused: Boolean(a.off),
      paused_until: null,
      sort_order: sortOrder,
      unit_key: unitKey,
      is_archived: Boolean(a.archived),
      stalled_ack_on: rawStalledAck,
      created_at: wallClockToUtcIso(startsOn, 12, 0, 0, timezone),
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    actions.push(actionRow);
    actionInfoByOldId.set(oldId, {
      row: actionRow,
      durationFactor,
      sourceRows: [],
    });

    // Action targets (`weekly` + `targetHist[]` — weight NOT multiplied!)
    const rawWeekly = readFiniteNumber(a.weekly);
    if (rawWeekly === null || rawWeekly <= 0) {
      return fail('invalid_field', `actions[${i}].weekly`, 'Action `weekly` target must be positive', byteSize);
    }
    const rawWeight =
      a.weight !== undefined && a.weight !== null ? readFiniteNumber(a.weight) : 1;
    if (rawWeight === null || rawWeight < 0 || rawWeight > 100) {
      return fail('invalid_field', `actions[${i}].weight`, 'Action `weight` must be between 0 and 100', byteSize);
    }
    const pointsWeight = r2(rawWeight);
    const currentWeeklyCanonical = r4(rawWeekly * durationFactor);

    const targetMapByDate = new Map<ISODate, number>();
    const rawHist = a.targetHist;
    if (Array.isArray(rawHist) && rawHist.length > 0) {
      for (let tIdx = 0; tIdx < rawHist.length; tIdx++) {
        const th = rawHist[tIdx];
        if (!isPlainObject(th)) {
          return fail('invalid_field', `actions[${i}].targetHist[${tIdx}]`, 'Target history entry must be an object', byteSize);
        }
        const from = typeof th.from === 'string' ? th.from.trim() : '';
        if (!isIsoDate(from)) {
          return fail('invalid_field', `actions[${i}].targetHist[${tIdx}].from`, 'Target history `from` must be YYYY-MM-DD', byteSize);
        }
        const thWeekly = readFiniteNumber(th.weekly);
        if (thWeekly === null || thWeekly <= 0) {
          return fail('invalid_field', `actions[${i}].targetHist[${tIdx}].weekly`, 'Target history `weekly` must be positive', byteSize);
        }
        targetMapByDate.set(from, r4(thWeekly * durationFactor));
      }
      const sortedDates = Array.from(targetMapByDate.keys()).sort();
      const latestDate = sortedDates[sortedDates.length - 1]!;
      if (targetMapByDate.get(latestDate) !== currentWeeklyCanonical) {
        const nextEff =
          latestDate < createdAtDate
            ? createdAtDate
            : addDays(latestDate, 1);
        targetMapByDate.set(nextEff, currentWeeklyCanonical);
      }
    } else {
      targetMapByDate.set(startsOn, currentWeeklyCanonical);
    }

    for (const [effFrom, canonicalWeekly] of Array.from(targetMapByDate.entries()).sort((x, y) =>
      x[0].localeCompare(y[0]),
    )) {
      actionTargets.push({
        id: makeId('action_target', `${oldId}:${effFrom}`),
        user_id: userId,
        action_id: newId,
        effective_from: effFrom,
        weekly_target: canonicalWeekly,
        points_weight: pointsWeight,
        created_at: wallClockToUtcIso(effFrom, 12, 0, 0, timezone),
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }

    // Action Goal Link (§4.3 ج)
    if (linkedGoal) {
      const rawGoalSince =
        typeof a.goalSince === 'string' && isIsoDate(a.goalSince.trim())
          ? a.goalSince.trim()
          : null;
      let fromDate: ISODate = rawGoalSince ?? firstLog ?? startsOn;
      if (firstLog !== null && fromDate < firstLog) {
        raisedLinkDates.push(`${name}: ${fromDate} -> ${firstLog}`);
        fromDate = firstLog;
      }
      actionGoalLinks.push({
        id: makeId('action_goal_link', `${oldId}:${linkedGoal.id}`),
        user_id: userId,
        action_id: newId,
        goal_id: linkedGoal.id,
        from_date: fromDate,
        to_date: null,
        created_at: wallClockToUtcIso(fromDate, 12, 0, 0, timezone),
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }
  }

  // Track goals with no linked actions for user review (§4.7 #4)
  const linkedGoalIds = new Set(actionGoalLinks.map((l) => l.goal_id));
  const goalsWithoutActions = goals
    .filter((g) => g.measure_type !== 'stages' && !linkedGoalIds.has(g.id))
    .map((g) => g.name);

  // 5. Logs (`rows[]` — §4.3 د)
  const logs: LogRow[] = [];
  let firstLogDate: ISODate | null = null;
  let lastLogDate: ISODate | null = null;
  let liveLogsCount = 0;
  let voidedLogsCount = 0;
  let correctionLogsCount = 0;

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i] as Record<string, unknown>;
    const rowOldId = (r.id as string).trim();
    const rowNewId = logOldToNew.get(rowOldId)!;
    const actionOldId = (r.actionId as string).trim();
    const actionInfo = actionInfoByOldId.get(actionOldId)!;
    const logDate = (r.date as string).trim();

    if (firstLogDate === null || logDate < firstLogDate) firstLogDate = logDate;
    if (lastLogDate === null || logDate > lastLogDate) lastLogDate = logDate;

    const rawQty = readFiniteNumber(r.qty);
    if (rawQty === null || rawQty < 0) {
      return fail('invalid_field', `rows[${i}].qty`, 'Row `qty` must be a non-negative number', byteSize);
    }

    const rawKind = typeof r.kind === 'string' ? r.kind.trim() : 'entry';
    if (rawKind !== 'entry' && rawKind !== 'correction') {
      return fail('invalid_field', `rows[${i}].kind`, 'Row `kind` must be entry or correction', byteSize);
    }
    const kind: LogKind = rawKind;

    let scope: LogScope | null = null;
    if (kind === 'correction') {
      const rawScope = typeof r.scope === 'string' ? r.scope.trim() : 'day';
      if (rawScope !== 'row' && rawScope !== 'day') {
        return fail('invalid_field', `rows[${i}].scope`, 'Correction `scope` must be row or day', byteSize);
      }
      scope = rawScope;
      correctionLogsCount++;
    }

    const rawSource = typeof r.source === 'string' ? r.source.trim() : 'manual';
    const source: LogSource = LOG_SOURCES.has(rawSource as LogSource)
      ? (rawSource as LogSource)
      : 'manual';

    const rawSupersedes = r.supersedes ?? [];
    if (!Array.isArray(rawSupersedes)) {
      return fail('invalid_field', `rows[${i}].supersedes`, 'Row `supersedes` must be an array', byteSize);
    }
    const supersedes: string[] = [];
    for (let sIdx = 0; sIdx < rawSupersedes.length; sIdx++) {
      const sid = typeof rawSupersedes[sIdx] === 'string' ? (rawSupersedes[sIdx] as string).trim() : '';
      const mappedSid = logOldToNew.get(sid);
      if (!mappedSid) {
        return fail(
          'missing_reference',
          `rows[${i}].supersedes[${sIdx}]`,
          `Supersedes references unknown row id "${sid}"`,
          byteSize,
        );
      }
      supersedes.push(mappedSid);
    }

    const rawStageId =
      typeof r.stageId === 'string' && r.stageId.trim()
        ? r.stageId.trim()
        : typeof r.stage_id === 'string' && r.stage_id.trim()
          ? r.stage_id.trim()
          : null;
    let stageId: string | null = null;
    if (rawStageId) {
      stageId = stageOldToNew.get(rawStageId) ?? (uuidSchema.safeParse(rawStageId).success ? rawStageId : null);
      if (!stageId) {
        return fail(
          'missing_reference',
          `rows[${i}].stageId`,
          `Row references unknown stageId "${rawStageId}"`,
          byteSize,
        );
      }
    }

    const { iso: loggedAtIso, defaultedToNoon } = localDateAndTimeToIso(
      logDate,
      r.at,
      timezone,
    );
    if (defaultedToNoon) defaultedLogTimeCount++;

    const voided = Boolean(r.voided);
    if (voided) voidedLogsCount++;
    else liveLogsCount++;

    const voidedAt = voided
      ? coerceTimestamp(r.voidedAt, loggedAtIso, timezone)
      : null;
    const editedAt =
      r.editedAt !== undefined && r.editedAt !== null && r.editedAt !== ''
        ? coerceTimestamp(r.editedAt, loggedAtIso, timezone)
        : null;

    const rawSeq = readFiniteNumber(r.n);
    const seq =
      rawSeq !== null && Number.isInteger(rawSeq) && rawSeq >= 0
        ? rawSeq
        : i + 1;

    const note =
      typeof r.note === 'string' && r.note.trim().length > 0
        ? r.note.trim()
        : null;
    if (note && note.length > 300) {
      return fail('invalid_field', `rows[${i}].note`, 'Row `note` exceeds 300 characters', byteSize);
    }

    const canonicalQty = stageId ? 1 : r4(rawQty * actionInfo.durationFactor);

    actionInfo.sourceRows.push({
      id: rowNewId,
      date: logDate,
      qty: stageId ? 1 : r4(rawQty),
      kind,
      scope,
      source,
      supersedes,
      voided,
      seq,
      loggedAtIso,
    });

    logs.push({
      id: rowNewId,
      user_id: userId,
      action_id: actionInfo.row.id,
      stage_id: stageId,
      log_date: logDate,
      logged_at: loggedAtIso,
      server_at: loggedAtIso,
      quantity: canonicalQty,
      kind,
      source,
      scope,
      supersedes,
      voided,
      voided_at: voidedAt,
      edited_at: editedAt,
      seq,
      note,
      client_mutation_id: null,
      created_at: loggedAtIso,
      updated_at: editedAt ?? voidedAt ?? loggedAtIso,
      deleted_at: null,
      server_updated_at: loggedAtIso,
      sync_seq: 0,
    });
  }

  // Sort logs: entries before corrections, then seq & logged_at (matches 0005_atomic_sync_and_import_rpcs.sql)
  logs.sort((a, b) => {
    const ka = a.kind === 'entry' ? 0 : 1;
    const kb = b.kind === 'entry' ? 0 : 1;
    if (ka !== kb) return ka - kb;
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.logged_at.localeCompare(b.logged_at);
  });

  // 6. Negative Habits & Negative Occurrences (§4.3 و — `tired` -> `fatigue`)
  const rawNegatives = parsedRaw.negatives ?? [];
  if (!Array.isArray(rawNegatives)) {
    return fail('invalid_field', 'negatives', '`negatives` must be an array', byteSize);
  }
  const negOldToNew = new Map<string, string>();
  const negHabitByNewId = new Map<string, NegativeHabitRow>();
  const negativeHabits: NegativeHabitRow[] = [];

  for (let i = 0; i < rawNegatives.length; i++) {
    const nh = rawNegatives[i];
    if (!isPlainObject(nh)) {
      return fail('invalid_field', `negatives[${i}]`, 'Negative habit must be an object', byteSize);
    }
    const oldId = typeof nh.id === 'string' ? nh.id.trim() : '';
    if (!oldId) {
      return fail('invalid_field', `negatives[${i}].id`, 'Negative habit `id` is required', byteSize);
    }
    if (negOldToNew.has(oldId)) {
      return fail('duplicate_id', `negatives[${i}].id`, `Duplicate negative habit id: ${oldId}`, byteSize);
    }
    const name = typeof nh.name === 'string' ? nh.name.trim() : '';
    if (!name || name.length > 80) {
      return fail('invalid_field', `negatives[${i}].name`, 'Negative habit `name` must be 1..80 characters', byteSize);
    }
    const rawWeight =
      nh.weight !== undefined && nh.weight !== null ? readFiniteNumber(nh.weight) : 1;
    if (rawWeight === null || rawWeight < 0.5 || rawWeight > 10) {
      return fail('invalid_field', `negatives[${i}].weight`, 'Negative habit `weight` must be between 0.5 and 10', byteSize);
    }

    const newId = mapOrGenerateId('negative', oldId, `neg-${i}`);
    negOldToNew.set(oldId, newId);
    const createdIso = coerceTimestamp(nh.since, createdAtIso, timezone);

    const row: NegativeHabitRow = {
      id: newId,
      user_id: userId,
      name,
      weight: r2(rawWeight),
      status: nh.archived ? 'archived' : 'active',
      sort_order: i,
      created_at: createdIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    negativeHabits.push(row);
    negHabitByNewId.set(newId, row);
  }

  const rawNegMap = parsedRaw.neg ?? {};
  if (!isPlainObject(rawNegMap)) {
    return fail('invalid_field', 'neg', '`neg` must be an object map', byteSize);
  }
  const negativeOccurrences: NegativeOccurrenceRow[] = [];
  for (const [dateKey, dayEntry] of Object.entries(rawNegMap).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    if (!isIsoDate(dateKey)) {
      return fail('invalid_field', `neg.${dateKey}`, `Invalid date key "${dateKey}" in neg`, byteSize);
    }
    if (!isPlainObject(dayEntry)) {
      return fail('invalid_field', `neg.${dateKey}`, '`neg[date]` must be an object', byteSize);
    }
    for (const [oldNegId, occVal] of Object.entries(dayEntry).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const mappedNegId = negOldToNew.get(oldNegId);
      if (!mappedNegId) {
        return fail(
          'missing_reference',
          `neg.${dateKey}.${oldNegId}`,
          `Negative occurrence references missing negative habit "${oldNegId}"`,
          byteSize,
        );
      }
      if (!isPlainObject(occVal)) {
        return fail(
          'invalid_field',
          `neg.${dateKey}.${oldNegId}`,
          'Negative occurrence entry must be an object',
          byteSize,
        );
      }
      const habit = negHabitByNewId.get(mappedNegId)!;
      const occurred = occVal.v === 1 || occVal.v === true;
      let reason: NegativeReason | null = null;
      if (typeof occVal.r === 'string' && occVal.r.trim().length > 0) {
        const rawR = occVal.r.trim();
        if (rawR === 'tired') {
          reason = 'fatigue';
          tiredToFatigueDates.push(`${dateKey}:${habit.name}`);
        } else if (NEGATIVE_REASONS.has(rawR as NegativeReason)) {
          reason = rawR as NegativeReason;
        } else {
          return fail(
            'invalid_field',
            `neg.${dateKey}.${oldNegId}.r`,
            `Invalid negative occurrence reason "${rawR}"`,
            byteSize,
          );
        }
      }

      const note =
        typeof occVal.note === 'string' && occVal.note.trim().length > 0
          ? occVal.note.trim()
          : null;
      if (note && note.length > 200) {
        return fail(
          'invalid_field',
          `neg.${dateKey}.${oldNegId}.note`,
          'Negative occurrence `note` exceeds 200 characters',
          byteSize,
        );
      }

      const occTs = wallClockToUtcIso(dateKey, 12, 0, 0, timezone);
      negativeOccurrences.push({
        id: makeId('negative_occurrence', `${oldNegId}:${dateKey}`),
        user_id: userId,
        negative_id: mappedNegId,
        log_date: dateKey,
        occurred,
        weight_applied: habit.weight,
        reason,
        note,
        created_at: occTs,
        updated_at: occTs,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }
  }

  // 7. Day Marks: reasons, notes, rest (ADR-02: orphaned notes promoted to justified/none; other without note accepted!)
  const rawReasons = parsedRaw.reasons ?? {};
  const rawNotes = parsedRaw.notes ?? {};
  const rawRest = parsedRaw.rest ?? {};
  if (!isPlainObject(rawReasons)) {
    return fail('invalid_field', 'reasons', '`reasons` must be an object map', byteSize);
  }
  if (!isPlainObject(rawNotes)) {
    return fail('invalid_field', 'notes', '`notes` must be an object map', byteSize);
  }
  if (!isPlainObject(rawRest)) {
    return fail('invalid_field', 'rest', '`rest` must be an object map', byteSize);
  }

  const allMarkDates = new Set<string>([
    ...Object.keys(rawReasons),
    ...Object.keys(rawNotes),
    ...Object.keys(rawRest),
  ]);
  const dayMarks: DayMarkRow[] = [];
  let nonEmptyNotesCount = 0;

  for (const dateKey of Array.from(allMarkDates).sort()) {
    const hasReason = Object.prototype.hasOwnProperty.call(rawReasons, dateKey);
    const hasNote = Object.prototype.hasOwnProperty.call(rawNotes, dateKey);
    const hasRest = Boolean(rawRest[dateKey]);

    if (!isIsoDate(dateKey)) {
      const pathPrefix = hasReason ? 'reasons' : hasNote ? 'notes' : 'rest';
      return fail('invalid_field', `${pathPrefix}.${dateKey}`, `Invalid ISO date key "${dateKey}"`, byteSize);
    }

    let note: string | null = null;
    if (hasNote && rawNotes[dateKey] !== null && rawNotes[dateKey] !== undefined) {
      if (typeof rawNotes[dateKey] !== 'string') {
        return fail('invalid_field', `notes.${dateKey}`, 'Day note must be a string', byteSize);
      }
      const trimmedNote = (rawNotes[dateKey] as string).trim();
      if (trimmedNote.length > 200) {
        return fail('invalid_field', `notes.${dateKey}`, 'Day note exceeds 200 characters', byteSize);
      }
      if (trimmedNote.length > 0) {
        note = trimmedNote;
        nonEmptyNotesCount++;
      }
    }

    const markTs = wallClockToUtcIso(dateKey, 12, 0, 0, timezone);

    if (hasReason && rawReasons[dateKey] !== null && rawReasons[dateKey] !== undefined && rawReasons[dateKey] !== '') {
      const rawR =
        typeof rawReasons[dateKey] === 'string'
          ? (rawReasons[dateKey] as string).trim()
          : '';
      if (!DAY_MARK_REASONS.has(rawR as DayMarkReason)) {
        return fail(
          'invalid_field',
          `reasons.${dateKey}`,
          `Invalid day reason "${rawR}"`,
          byteSize,
        );
      }
      if (hasRest) {
        justifiedOverRestDates.push(dateKey);
      }
      dayMarks.push({
        id: makeId('day_mark', dateKey),
        user_id: userId,
        day_date: dateKey,
        kind: 'justified',
        reason: rawR as DayMarkReason,
        note,
        created_at: markTs,
        updated_at: markTs,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    } else if (hasRest) {
      dayMarks.push({
        id: makeId('day_mark', dateKey),
        user_id: userId,
        day_date: dateKey,
        kind: 'rest',
        reason: null,
        note,
        created_at: markTs,
        updated_at: markTs,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    } else if (note !== null) {
      // ADR-02: preserve orphaned note by promoting to justified/none and documenting in report!
      orphanedNotesPromoted.push(dateKey);
      dayMarks.push({
        id: makeId('day_mark', dateKey),
        user_id: userId,
        day_date: dateKey,
        kind: 'justified',
        reason: 'none',
        note,
        created_at: markTs,
        updated_at: markTs,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }
  }

  // 8. Action Exceptions (`exc{}` — §4.3 و)
  const rawExc = parsedRaw.exc ?? {};
  if (!isPlainObject(rawExc)) {
    return fail('invalid_field', 'exc', '`exc` must be an object map', byteSize);
  }
  const actionExceptions: ActionExceptionRow[] = [];
  for (const [oldActionId, excList] of Object.entries(rawExc).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const mappedActionId = actionOldToNew.get(oldActionId);
    if (!mappedActionId) {
      return fail(
        'missing_reference',
        `exc.${oldActionId}`,
        `Exception references missing action "${oldActionId}"`,
        byteSize,
      );
    }
    if (!Array.isArray(excList)) {
      return fail('invalid_field', `exc.${oldActionId}`, '`exc[actionId]` must be an array', byteSize);
    }
    for (let eIdx = 0; eIdx < excList.length; eIdx++) {
      const ex = excList[eIdx];
      if (!isPlainObject(ex)) {
        return fail('invalid_field', `exc.${oldActionId}[${eIdx}]`, 'Exception entry must be an object', byteSize);
      }
      const from = typeof ex.from === 'string' ? ex.from.trim() : '';
      const to = typeof ex.to === 'string' ? ex.to.trim() : '';
      if (!isIsoDate(from)) {
        return fail('invalid_field', `exc.${oldActionId}[${eIdx}].from`, 'Exception `from` must be YYYY-MM-DD', byteSize);
      }
      if (!isIsoDate(to) || to < from) {
        return fail('invalid_field', `exc.${oldActionId}[${eIdx}].to`, 'Exception `to` must be YYYY-MM-DD >= `from`', byteSize);
      }
      const rawR = typeof ex.reason === 'string' ? ex.reason.trim() : '';
      if (!EXCEPTION_REASONS.has(rawR as ExceptionReason)) {
        return fail('invalid_field', `exc.${oldActionId}[${eIdx}].reason`, `Invalid exception reason "${rawR}"`, byteSize);
      }
      const note =
        typeof ex.note === 'string' && ex.note.trim().length > 0
          ? ex.note.trim()
          : null;
      if (note && note.length > 200) {
        return fail('invalid_field', `exc.${oldActionId}[${eIdx}].note`, 'Exception `note` exceeds 200 characters', byteSize);
      }
      const exTs = wallClockToUtcIso(from, 12, 0, 0, timezone);
      actionExceptions.push({
        id: makeId('action_exception', `${oldActionId}:${eIdx}:${from}:${to}`),
        user_id: userId,
        action_id: mappedActionId,
        from_date: from,
        to_date: to,
        reason: rawR as ExceptionReason,
        note,
        created_at: exTs,
        updated_at: exTs,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }
  }

  // 9. Week Snapshots (`weekSnaps{}` — §7.6, §4.3 هـ, §4.6 Level 2)
  const rawWeekSnaps = parsedRaw.weekSnaps ?? {};
  if (!isPlainObject(rawWeekSnaps)) {
    return fail('invalid_field', 'weekSnaps', '`weekSnaps` must be an object map', byteSize);
  }
  const weekTargets: WeekTargetRow[] = [];
  const weekSnapshots: WeekSnapshotRow[] = [];
  const goalWeekSnapshots: GoalWeekSnapshotRow[] = [];
  let lastWeekSnapshot: ISODate | null = null;

  for (const [wsKey, snapRaw] of Object.entries(rawWeekSnaps).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    if (!isIsoDate(wsKey) || dayOfWeek(wsKey) !== weekStart) {
      return fail(
        'invalid_week_snapshot_key',
        `weekSnaps.${wsKey}`,
        `Week snapshot key "${wsKey}" is not a valid week start for weekStart=${weekStart}`,
        byteSize,
        { invalidWeekSnapshotKey: wsKey },
      );
    }
    if (!isPlainObject(snapRaw)) {
      return fail('invalid_field', `weekSnaps.${wsKey}`, 'Week snapshot entry must be an object', byteSize);
    }
    if (lastWeekSnapshot === null || wsKey > lastWeekSnapshot) {
      lastWeekSnapshot = wsKey;
    }

    const snapAtIso = coerceTimestamp(
      snapRaw.at,
      wallClockToUtcIso(weekEndOf(wsKey), 23, 59, 0, timezone),
      timezone,
    );
    const rawWhy = typeof snapRaw.why === 'string' ? snapRaw.why.trim() : 'close';
    const why: WeekSnapshotReason = SNAP_REASONS.has(rawWhy as WeekSnapshotReason)
      ? (rawWhy as WeekSnapshotReason)
      : 'close';

    // Actions targets in snapshot
    if (isPlainObject(snapRaw.actions)) {
      for (const [oldActionId, snapActionVal] of Object.entries(snapRaw.actions).sort((a, b) =>
        a[0].localeCompare(b[0]),
      )) {
        const actionInfo = actionInfoByOldId.get(oldActionId);
        if (!actionInfo) {
          skippedItems.push({
            kind: 'unknown_snapshot_action',
            path: `weekSnaps.${wsKey}.actions.${oldActionId}`,
            label: oldActionId,
            reason: 'Action not present in actions[] list',
          });
          continue;
        }
        if (!isPlainObject(snapActionVal)) {
          return fail(
            'invalid_field',
            `weekSnaps.${wsKey}.actions.${oldActionId}`,
            'Snapshot action entry must be an object',
            byteSize,
          );
        }
        const rawQuota = readFiniteNumber(snapActionVal.quota);
        const rawWeight = readFiniteNumber(snapActionVal.weight);
        if (rawQuota === null || rawQuota < 0) {
          return fail(
            'invalid_field',
            `weekSnaps.${wsKey}.actions.${oldActionId}.quota`,
            'Snapshot `quota` must be non-negative',
            byteSize,
          );
        }
        if (rawWeight === null || rawWeight < 0 || rawWeight > 100) {
          return fail(
            'invalid_field',
            `weekSnaps.${wsKey}.actions.${oldActionId}.weight`,
            'Snapshot `weight` must be between 0 and 100',
            byteSize,
          );
        }

        const canonicalQuota = r4(rawQuota * actionInfo.durationFactor);
        const weightSnap = r2(rawWeight);
        // ADR-14 #1: points_weight is points per USER unit, NOT per second!
        const requiredPoints = r2(rawQuota * weightSnap);

        weekTargets.push({
          id: makeId('week_target', `${oldActionId}:${wsKey}`),
          user_id: userId,
          action_id: actionInfo.row.id,
          week_start: wsKey,
          expected_days: null,
          available_days: null,
          original_target: canonicalQuota,
          adjusted_target: canonicalQuota,
          weight_snapshot: weightSnap,
          required_points: requiredPoints,
          snapshot_at: snapAtIso,
          frozen_at: snapAtIso,
          created_at: snapAtIso,
          updated_at: snapAtIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        });
      }
    }

    // Goals in snapshot (`goal_week_snapshots`)
    if (isPlainObject(snapRaw.goals)) {
      for (const [oldGoalId, snapGoalVal] of Object.entries(snapRaw.goals).sort((a, b) =>
        a[0].localeCompare(b[0]),
      )) {
        const mappedGoalId = goalOldToNew.get(oldGoalId);
        if (!mappedGoalId) {
          skippedItems.push({
            kind: 'unknown_snapshot_goal',
            path: `weekSnaps.${wsKey}.goals.${oldGoalId}`,
            label: oldGoalId,
            reason: 'Goal not present in goals[] list',
          });
          continue;
        }
        if (!isPlainObject(snapGoalVal)) {
          return fail(
            'invalid_field',
            `weekSnaps.${wsKey}.goals.${oldGoalId}`,
            'Snapshot goal entry must be an object',
            byteSize,
          );
        }
        const rawTotal = readFiniteNumber(snapGoalVal.total);
        if (rawTotal === null || rawTotal < 0) {
          return fail(
            'invalid_field',
            `weekSnaps.${wsKey}.goals.${oldGoalId}.total`,
            'Snapshot goal `total` must be non-negative',
            byteSize,
          );
        }
        const gFactor = goalDurationFactorByNewId.get(mappedGoalId) ?? 1;
        goalWeekSnapshots.push({
          id: makeId('goal_week_snapshot', `${oldGoalId}:${wsKey}`),
          user_id: userId,
          goal_id: mappedGoalId,
          week_start: wsKey,
          total_target: r4(rawTotal * gFactor),
          created_at: snapAtIso,
          updated_at: snapAtIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        });
      }
    }

    // Negative deduction & negatives map in week_snapshots (§4.3 هـ — auto-fill if missing!)
    const hasDeduction =
      snapRaw.deduction !== undefined &&
      snapRaw.deduction !== null &&
      readFiniteNumber(snapRaw.deduction) !== null;
    const hasNegativesMap = isPlainObject(snapRaw.negatives);

    let deductionValue: number;
    let computedDeduction = false;
    if (hasDeduction) {
      const parsedDed = readFiniteNumber(snapRaw.deduction)!;
      if (parsedDed < 0) {
        return fail('invalid_field', `weekSnaps.${wsKey}.deduction`, 'Snapshot `deduction` must be non-negative', byteSize);
      }
      deductionValue = r2(parsedDed);
    } else {
      computedDeduction = true;
      const wsEnd = weekEndOf(wsKey);
      let sum = 0;
      for (const occ of negativeOccurrences) {
        if (occ.occurred && occ.log_date >= wsKey && occ.log_date <= wsEnd) {
          sum += occ.weight_applied;
        }
      }
      deductionValue = r2(sum);
    }

    const negativesJson: Record<string, Json> = {};
    let filledNegatives = false;
    if (hasNegativesMap) {
      for (const [oldNegId, negMeta] of Object.entries(
        snapRaw.negatives as Record<string, unknown>,
      )) {
        const mappedNegId = negOldToNew.get(oldNegId);
        if (!mappedNegId) {
          skippedItems.push({
            kind: 'unknown_snapshot_negative',
            path: `weekSnaps.${wsKey}.negatives.${oldNegId}`,
            label: oldNegId,
            reason: 'Negative habit not present in negatives[] list',
          });
          continue;
        }
        if (isPlainObject(negMeta)) {
          const w = readFiniteNumber(negMeta.weight);
          if (w !== null && w >= 0) {
            negativesJson[mappedNegId] = { weight: r2(w) };
          }
        } else {
          const w = readFiniteNumber(negMeta);
          if (w !== null && w >= 0) {
            negativesJson[mappedNegId] = { weight: r2(w) };
          }
        }
      }
    } else {
      filledNegatives = true;
      for (const nh of negativeHabits) {
        if (nh.status === 'active' && nh.deleted_at === null) {
          negativesJson[nh.id] = { weight: nh.weight };
        }
      }
    }

    if (computedDeduction || filledNegatives) {
      computedSnapshotDeductions.push({
        weekStart: wsKey,
        deduction: deductionValue,
        computedDeduction,
        filledNegatives,
      });
    }

    weekSnapshots.push({
      id: makeId('week_snapshot', wsKey),
      user_id: userId,
      week_start: wsKey,
      snapshot_at: snapAtIso,
      reason: why,
      deduction: deductionValue,
      negatives: negativesJson,
      created_at: snapAtIso,
      updated_at: snapAtIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    });
  }

  // 10. Templates (`templates[]` — §4.3 و — each template converts with its OWN unit factor!)
  const rawTemplates = parsedRaw.templates ?? [];
  if (!Array.isArray(rawTemplates)) {
    return fail('invalid_field', 'templates', '`templates` must be an array', byteSize);
  }
  const templates: TemplateRow[] = [];
  const seenTemplateIds = new Set<string>();

  for (let i = 0; i < rawTemplates.length; i++) {
    const tpl = rawTemplates[i];
    if (!isPlainObject(tpl)) {
      return fail('invalid_field', `templates[${i}]`, 'Template entry must be an object', byteSize);
    }
    const oldId = typeof tpl.id === 'string' ? tpl.id.trim() : '';
    if (oldId && seenTemplateIds.has(oldId)) {
      return fail('duplicate_id', `templates[${i}].id`, `Duplicate template id: ${oldId}`, byteSize);
    }
    if (oldId) seenTemplateIds.add(oldId);

    const name = typeof tpl.name === 'string' ? tpl.name.trim() : '';
    if (!name || name.length > 80) {
      return fail('invalid_field', `templates[${i}].name`, 'Template `name` must be 1..80 characters', byteSize);
    }
    const metricRaw = typeof tpl.metric === 'string' ? tpl.metric.trim() : 'count';
    if (!MEASURE_TYPES.has(metricRaw as MeasureType)) {
      return fail('invalid_field', `templates[${i}].metric`, 'Invalid template `metric`', byteSize);
    }
    const tplMeasure = metricRaw as MeasureType;
    const { unit: tplUnit, unitKey: tplUnitKey } = normalizeUnitAndKey(
      tpl.unit,
      tplMeasure,
      locale,
    );
    let tplFactor = 1;
    if (tplMeasure === 'duration') {
      const f = durationSecondsFactor(tplUnitKey, tplUnit);
      if (f === null) {
        unknownDurationUnits.push({
          path: `templates[${i}].unit`,
          name,
          unit: tplUnit,
        });
        return fail(
          'unknown_duration_unit',
          `templates[${i}].unit`,
          `Unknown duration unit "${tplUnit}" on template "${name}"`,
          byteSize,
          { unknownDurationUnits },
        );
      }
      tplFactor = f;
    }

    const rawTplTotal = readFiniteNumber(tpl.total);
    const tplTotal =
      rawTplTotal !== null && rawTplTotal >= 0
        ? r4(rawTplTotal * tplFactor)
        : 0;

    const convertedTplActions: Json[] = [];
    if (Array.isArray(tpl.actions)) {
      for (let aIdx = 0; aIdx < tpl.actions.length; aIdx++) {
        const ta = tpl.actions[aIdx];
        if (!isPlainObject(ta)) continue;
        const taUnitRaw =
          typeof ta.unit === 'string' && ta.unit.trim().length > 0
            ? ta.unit.trim()
            : tplUnit;
        const taUnitKey = deriveUnitKey(taUnitRaw);
        let taFactor = 1;
        if (tplMeasure === 'duration') {
          const explicitFactor = durationSecondsFactor(taUnitKey, taUnitRaw);
          if (explicitFactor === null) {
            unknownDurationUnits.push({
              path: `templates[${i}].actions[${aIdx}].unit`,
              name: typeof ta.name === 'string' ? ta.name.trim() || name : name,
              unit: taUnitRaw,
            });
            return fail(
              'unknown_duration_unit',
              `templates[${i}].actions[${aIdx}].unit`,
              `Unknown duration unit "${taUnitRaw}" on template action in "${name}"`,
              byteSize,
              { unknownDurationUnits },
            );
          }
          taFactor = explicitFactor;
        }
        const rawTaWeekly = readFiniteNumber(ta.weekly);
        const rawTaStep = readFiniteNumber(ta.step);
        const rawTaWeight = readFiniteNumber(ta.weight);
        convertedTplActions.push({
          name: typeof ta.name === 'string' ? ta.name.trim() : '',
          unit: taUnitRaw,
          unitKey: taUnitKey,
          weekly: rawTaWeekly !== null ? r4(rawTaWeekly * taFactor) : 0,
          step: rawTaStep !== null ? r4(rawTaStep * taFactor) : taFactor,
          weight: rawTaWeight !== null ? r2(rawTaWeight) : 1,
          repeat: (isPlainObject(ta.repeat) ? (ta.repeat as Json) : { type: 'daily' }),
        });
      }
    }

    const newTplId = mapOrGenerateId('template', oldId || null, `tpl-${i}`);
    templates.push({
      id: newTplId,
      user_id: userId,
      name,
      kind: 'goal',
      payload: {
        metric: tplMeasure,
        unit: tplUnit,
        unitKey: tplUnitKey,
        total: tplTotal,
        actions: convertedTplActions,
      },
      created_at: createdAtIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    });
  }

  // 11. Timers (`timers{}` — §4.3 و, §4.4 #2)
  const rawTimers = parsedRaw.timers ?? {};
  if (!isPlainObject(rawTimers)) {
    return fail('invalid_field', 'timers', '`timers` must be an object map', byteSize);
  }
  const timerSessions: TimerSessionRow[] = [];

  for (const [oldActionId, timerVal] of Object.entries(rawTimers).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const actionInfo = actionInfoByOldId.get(oldActionId);
    if (!actionInfo) {
      return fail(
        'missing_reference',
        `timers.${oldActionId}`,
        `Timer references missing action "${oldActionId}"`,
        byteSize,
      );
    }
    if (!isPlainObject(timerVal)) {
      return fail('invalid_field', `timers.${oldActionId}`, 'Timer entry must be an object', byteSize);
    }
    const timerDate = typeof timerVal.date === 'string' ? timerVal.date.trim() : '';
    if (!isIsoDate(timerDate)) {
      return fail('invalid_field', `timers.${oldActionId}.date`, 'Timer `date` must be YYYY-MM-DD', byteSize);
    }
    const startedMs = readFiniteNumber(timerVal.startedAt) ?? 0;
    const accumMs = readFiniteNumber(timerVal.accumMs) ?? 0;
    const seconds = Math.max(0, Math.round(accumMs / 1000));
    const running = startedMs > 0;
    const startedAtIso = running
      ? new Date(startedMs).toISOString()
      : wallClockToUtcIso(timerDate, 12, 0, 0, timezone);

    if (running) {
      runningTimerActionNames.push(actionInfo.row.name);
    }

    const isHourOrMin =
      actionInfo.row.unit_key === 'u_hour' || actionInfo.row.unit_key === 'u_minute';
    if (!isHourOrMin) {
      stuckTimers.push({
        actionId: actionInfo.row.id,
        actionName: actionInfo.row.name,
        unit: actionInfo.row.unit,
        logDate: timerDate,
        seconds,
        running,
        assumedFactor: 3600,
      });
    }

    timerSessions.push({
      id: makeId('timer_session', `${oldActionId}:${timerDate}`),
      user_id: userId,
      action_id: actionInfo.row.id,
      started_at: startedAtIso,
      ended_at: running ? null : startedAtIso,
      seconds,
      log_date: timerDate,
      status: running ? 'running' : 'done',
      log_id: null,
      created_at: startedAtIso,
      updated_at: nowIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    });
  }

  // 12. Meta backups & migration note -> export_snapshots (§4.3 أ)
  const exportSnapshots: ExportSnapshotRow[] = [];
  const migrationMetaNote =
    typeof meta.migration === 'string' && meta.migration.trim().length > 0
      ? meta.migration.trim().slice(0, 280)
      : null;

  if (Array.isArray(meta.backups)) {
    for (let bIdx = 0; bIdx < meta.backups.length; bIdx++) {
      const b = meta.backups[bIdx];
      const bDate = isPlainObject(b)
        ? coerceTimestamp(b.at ?? b.date ?? b.createdAt, createdAtIso, timezone)
        : coerceTimestamp(b, createdAtIso, timezone);
      const bNote =
        isPlainObject(b) && typeof b.note === 'string' && b.note.trim().length > 0
          ? b.note.trim().slice(0, 280)
          : `v${sourceVersion}-legacy-backup`;
      exportSnapshots.push({
        id: makeId('export_snapshot', `legacy-backup-${bIdx}:${bDate}`),
        user_id: userId,
        schema_version: sourceVersion,
        record_counts: {},
        byte_size: null,
        restore_tested_at: null,
        restore_ok: null,
        note: bNote,
        created_at: bDate,
        server_updated_at: nowIso,
        sync_seq: 0,
      });
    }
  }

  const tables: BackupTablesPayload = {
    profiles: [profileRow],
    periods,
    goals,
    stage_items: stageItems,
    actions,
    action_goal_links: actionGoalLinks,
    action_targets: actionTargets,
    logs,
    week_targets: weekTargets,
    week_snapshots: weekSnapshots,
    goal_week_snapshots: goalWeekSnapshots,
    goal_completions: [],
    day_marks: dayMarks,
    action_exceptions: actionExceptions,
    goal_links: goalLinks,
    negative_habits: negativeHabits,
    negative_occurrences: negativeOccurrences,
    templates,
    timer_sessions: timerSessions,
    goal_changes: goalChanges,
    action_adjustments: [],
    export_snapshots: exportSnapshots,
    sync_conflicts: [],
  };

  // Row cap enforcement (ADR-12: <= 50,000 rows)
  let totalRows = 0;
  for (const rows of Object.values(tables)) {
    totalRows += rows.length;
  }
  if (totalRows > MAX_IMPORT_ROWS) {
    return fail(
      'too_many_rows',
      'root',
      `Converted row count (${totalRows}) exceeds maximum limit of ${MAX_IMPORT_ROWS}`,
      byteSize,
    );
  }

  const sourceSha256 = await sha256Hex(rawText);
  const fingerprint = buildV11ImportFingerprint({
    sourceVersion,
    actionsCount: actions.length,
    lastLogDate,
    sourceSha256,
  });

  // Collect explicit assumptions (§4.7 #3)
  const assumptions: V11AssumptionRecord[] = [];
  if (negativeOccurrences.length > 0) {
    assumptions.push({
      code: 'negative_retroactive_weight',
      count: negativeOccurrences.length,
      details: ['Applied each negative habit current weight to historical occurrences'],
    });
  }
  if (intervalAnchorActions.length > 0) {
    assumptions.push({
      code: 'interval_anchor_from_since',
      count: intervalAnchorActions.length,
      details: intervalAnchorActions,
    });
  }
  if (defaultedLogTimeCount > 0) {
    assumptions.push({
      code: 'defaulted_log_time_noon',
      count: defaultedLogTimeCount,
      details: [`${defaultedLogTimeCount} log row(s) defaulted to 12:00 local time`],
    });
  }
  if (raisedLinkDates.length > 0) {
    assumptions.push({
      code: 'raised_link_from_date',
      count: raisedLinkDates.length,
      details: raisedLinkDates,
    });
  }
  if (justifiedOverRestDates.length > 0) {
    assumptions.push({
      code: 'justified_over_rest',
      count: justifiedOverRestDates.length,
      details: justifiedOverRestDates,
    });
  }
  if (orphanedNotesPromoted.length > 0) {
    assumptions.push({
      code: 'promoted_orphaned_note',
      count: orphanedNotesPromoted.length,
      details: orphanedNotesPromoted,
    });
  }
  if (generatedIdList.length > 0) {
    assumptions.push({
      code: 'generated_uuids',
      count: generatedIdList.length,
      details: generatedIdList.slice(0, 50),
    });
  }
  if (emptyUnitDefaults.length > 0) {
    assumptions.push({
      code: 'empty_unit_defaulted',
      count: emptyUnitDefaults.length,
      details: emptyUnitDefaults,
    });
  }
  if (tiredToFatigueDates.length > 0) {
    assumptions.push({
      code: 'tired_mapped_to_fatigue',
      count: tiredToFatigueDates.length,
      details: tiredToFatigueDates,
    });
  }

  const counts: V11SourceCounts = {
    periods: periods.length,
    goals: goals.length,
    stage_items: stageItems.length,
    actions: actions.length,
    action_goal_links: actionGoalLinks.length,
    action_targets: actionTargets.length,
    logs_all: logs.length,
    logs_live: liveLogsCount,
    logs_voided: voidedLogsCount,
    logs_corrections: correctionLogsCount,
    week_targets: weekTargets.length,
    week_snapshots: weekSnapshots.length,
    goal_week_snapshots: goalWeekSnapshots.length,
    day_marks: dayMarks.length,
    action_exceptions: actionExceptions.length,
    goal_links: goalLinks.length,
    negative_habits: negativeHabits.length,
    negative_occurrences: negativeOccurrences.length,
    templates: templates.length,
    timer_sessions: timerSessions.length,
    goal_changes: goalChanges.length,
  };

  const sourceActions: V11SourceActionSummary[] = Array.from(
    actionInfoByOldId.entries(),
  ).map(([oldId, info]) => ({
    oldId,
    newId: info.row.id,
    name: info.row.name,
    measureType: info.row.measure_type,
    unit: info.row.unit,
    unitKey: info.row.unit_key,
    durationFactor: info.durationFactor,
    sourceRows: info.sourceRows,
  }));

  return {
    ok: true,
    sourceVersion,
    sourceSha256,
    fingerprint,
    byteSize,
    tables,
    preview: {
      sourceVersion,
      locale,
      timezone,
      weekStart,
      firstLogDate,
      lastLogDate,
      lastWeekSnapshot,
      notesCount: nonEmptyNotesCount,
      totalRows,
      byteSize,
      counts,
    },
    idMap,
    sourceActions,
    orphanedNotesPromoted,
    computedSnapshotDeductions,
    stuckTimers,
    runningTimerActionNames,
    carriedActionNames,
    goalsWithoutActions,
    skippedItems,
    assumptions,
    migrationMetaNote,
  };
}
