import type { SyncConflictRow } from '@/lib/supabase/types';

export const DISMISSED_CONFLICTS_META_KEY = 'dismissed_conflict_ids' as const;

export interface ParsedSyncConflict {
  id: string;
  createdAt: string;
  tableName: string;
  logDate: string | null;
  scope: string | null;
  existingQuantity: number | null;
  newQuantity: number | null;
  resolution: string;
}

export function parseDismissedConflictIds(
  rawMetaValue: string | undefined,
): Set<string> {
  if (!rawMetaValue) return new Set();
  try {
    const parsed = JSON.parse(rawMetaValue) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x): x is string => typeof x === 'string'));
    }
  } catch {
    // Ignore corrupt meta entry
  }
  return new Set();
}

export function serializeDismissedConflictIds(ids: ReadonlySet<string>): string {
  return JSON.stringify(Array.from(ids));
}

export function extractVisibleConflicts(
  rows: readonly SyncConflictRow[],
  dismissedIds: ReadonlySet<string>,
): ParsedSyncConflict[] {
  const result: ParsedSyncConflict[] = [];
  for (const row of rows) {
    if (dismissedIds.has(row.id)) continue;
    const payload =
      row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {};
    const logDate =
      typeof payload.log_date === 'string' ? payload.log_date : null;
    const scope = typeof payload.scope === 'string' ? payload.scope : null;
    const existingQty =
      typeof payload.existing_quantity === 'number' &&
      Number.isFinite(payload.existing_quantity)
        ? payload.existing_quantity
        : null;
    const newQty =
      typeof payload.new_quantity === 'number' &&
      Number.isFinite(payload.new_quantity)
        ? payload.new_quantity
        : null;

    result.push({
      id: row.id,
      createdAt: row.created_at,
      tableName: row.table_name,
      logDate,
      scope,
      existingQuantity: existingQty,
      newQuantity: newQty,
      resolution: row.resolution,
    });
  }
  return result;
}
