import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  deriveUnitKey,
  durationSecondsFactor,
  toCanonicalUnits,
  toUserUnits,
  unitsMatch,
} from '@/lib/calc/units';
import { exportLocalCsv } from '@/lib/data/csv-export';
import {
  exportLocalBackup,
  validateImportBackup,
} from '@/lib/data/export-import';
import {
  actionGoalLinksRepository,
  actionsRepository,
  goalsRepository,
  loadAppState,
  logsRepository,
  templatesRepository,
} from '@/lib/data/repositories';
import {
  applyActionTemplatePayload,
  applyGoalTemplatePayload,
  buildActionTemplatePayload,
  buildGoalTemplatePayload,
} from '@/lib/data/template-helpers';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import type { Json } from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_free_units_${crypto.randomUUID()}`);
  openDbs.push(db);
  return db;
}

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop();
    if (db) {
      db.close();
      await db.delete();
    }
  }
});

const FREE_UNITS = ['جزء', 'حزب', 'ركعة', 'pomodoro'] as const;

describe('Pure Free-Text Custom Units (ADR-22) — zero coercion, unit_key === null & full round-trip', () => {
  it('keeps unknown free-text units unmapped (unit_key === null) and leaves values verbatim', () => {
    for (const unit of FREE_UNITS) {
      expect(deriveUnitKey(unit)).toBeNull();
      expect(durationSecondsFactor(null, unit)).toBeNull();
      expect(toCanonicalUnits(5, 'count', null, unit)).toBe(5);
      expect(toUserUnits(5, 'count', null, unit)).toBe(5);
      // Even if a user explicitly picks duration with a non-time free unit, math never corrupts it
      expect(toCanonicalUnits(3, 'duration', null, unit)).toBe(3);
      expect(toUserUnits(3, 'duration', null, unit)).toBe(3);

      expect(
        unitsMatch(
          { measure_type: 'count', unit },
          { measure_type: 'count', unit },
        ),
      ).toBe(true);
      expect(
        unitsMatch(
          { measure_type: 'count', unit },
          { measure_type: 'count', unit: ` ${unit} ` },
        ),
      ).toBe(true);
      expect(
        unitsMatch(
          { measure_type: 'count', unit },
          { measure_type: 'duration', unit },
        ),
      ).toBe(false);
    }

    expect(
      unitsMatch(
        { measure_type: 'count', unit: 'جزء' },
        { measure_type: 'count', unit: 'حزب' },
      ),
    ).toBe(false);
    expect(
      unitsMatch(
        { measure_type: 'count', unit: 'ركعة' },
        { measure_type: 'count', unit: 'pomodoro' },
      ),
    ).toBe(false);
  });

  it('creates, updates, links, templates, and exports free custom units verbatim across DB, JSON & CSV', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const now = new Date('2026-06-15T10:00:00.000Z');
    const today = '2026-06-15';

    const createdGoals: Record<string, string> = {};
    const createdActions: Record<string, string> = {};

    for (const unit of FREE_UNITS) {
      const unitKey = deriveUnitKey(unit);
      expect(unitKey).toBeNull();

      const goal = await goalsRepository.create(
        db,
        {
          name: `هدف ${unit}`,
          measure_type: 'count',
          unit,
          unit_key: unitKey,
          total_target: 30,
          deadline: '2026-07-15',
        },
        { now, timezone: tz },
      );
      expect(goal.unit).toBe(unit);
      expect(goal.unit_key).toBeNull();
      createdGoals[unit] = goal.id;

      const { action } = await actionsRepository.create(
        db,
        {
          goal_id: null,
          name: `فعل ${unit}`,
          measure_type: 'count',
          unit,
          unit_key: unitKey,
          recurrence: 'daily',
          weekly_target: 7,
          points_weight: 1,
          input_step: 1,
          starts_on: today,
        },
        { now, timezone: tz },
      );
      expect(action.unit).toBe(unit);
      expect(action.unit_key).toBeNull();
      createdActions[unit] = action.id;

      // Link standalone action to matching goal using `unitsMatch`
      await actionGoalLinksRepository.linkActionToGoal(
        db,
        { actionId: action.id, goalId: goal.id, fromDate: today },
        { now, timezone: tz },
      );

      await logsRepository.addEntry(
        db,
        {
          action_id: action.id,
          log_date: today,
          quantity: 2,
        },
        { now, timezone: tz },
      );

      // Save & apply goal template
      const gPayload = buildGoalTemplatePayload(
        {
          name: `قالب هدف ${unit}`,
          measure_type: 'count',
          unit,
          unit_key: unitKey,
          total_target: 30,
          deadline: '2026-07-15',
        },
        today,
      );
      expect(gPayload.unit).toBe(unit);
      expect(gPayload.unit_key).toBeNull();
      await templatesRepository.create(
        db,
        {
          name: `قالب هدف ${unit}`,
          kind: 'goal',
          payload: gPayload as unknown as Json,
        },
        { now, timezone: tz },
      );
      const appliedGoal = applyGoalTemplatePayload(gPayload, '2026-08-01');
      expect(appliedGoal.unit).toBe(unit);
      expect(appliedGoal.unit_key).toBeNull();
      expect(appliedGoal.total_target).toBe(30);

      // Save & apply action template
      const aPayload = buildActionTemplatePayload({
        name: `قالب فعل ${unit}`,
        measure_type: 'count',
        unit,
        unit_key: unitKey,
        weekly_target: 14,
        points_weight: 1.5,
        recurrence: 'daily',
        input_step: 2,
      });
      expect(aPayload.unit).toBe(unit);
      expect(aPayload.unit_key).toBeNull();
      await templatesRepository.create(
        db,
        {
          name: `قالب فعل ${unit}`,
          kind: 'action',
          payload: aPayload as unknown as Json,
        },
        { now, timezone: tz },
      );
      const appliedAction = applyActionTemplatePayload(aPayload, '2026-08-01');
      expect(appliedAction.unit).toBe(unit);
      expect(appliedAction.unit_key).toBeNull();
      expect(appliedAction.weekly_target).toBe(14);
      expect(appliedAction.input_step).toBe(2);
    }

    // Update an unlinked goal & action from one free unit to another -> remains verbatim with unit_key === null
    const freshGoal = await goalsRepository.create(
      db,
      {
        name: 'هدف قابل للتعديل',
        measure_type: 'count',
        unit: 'جزء',
        unit_key: deriveUnitKey('جزء'),
        total_target: 10,
      },
      { now, timezone: tz },
    );
    const updatedGoal = await goalsRepository.updateDetails(
      db,
      freshGoal.id,
      { unit: 'ركعة', total_target: 20 },
      { now, timezone: tz },
    );
    expect(updatedGoal).not.toBeNull();
    expect(updatedGoal?.unit).toBe('ركعة');
    expect(updatedGoal?.unit_key).toBeNull();

    // Reject cross-unit linking
    await expect(
      actionGoalLinksRepository.linkActionToGoal(
        db,
        {
          actionId: createdActions['حزب']!,
          goalId: createdGoals['جزء']!,
          fromDate: today,
        },
        { now, timezone: tz },
      ),
    ).rejects.toThrow();

    // Verify loadAppState preserves every free unit verbatim
    const state = await loadAppState(db, { now });
    for (const unit of FREE_UNITS) {
      const g = state.ctx.goals.find((r) => r.id === createdGoals[unit]);
      const a = state.ctx.actions.find((r) => r.id === createdActions[unit]);
      expect(g?.unit).toBe(unit);
      expect(g?.unit_key).toBeNull();
      expect(a?.unit).toBe(unit);
      expect(a?.unit_key).toBeNull();
    }

    // Verify JSON export + schema validation preserves verbatim units and unit_key: null
    const jsonExport = await exportLocalBackup(db, {
      now,
      timezone: tz,
      recordSnapshot: false,
    });
    const validation = await validateImportBackup(jsonExport.jsonText);
    expect(validation.ok).toBe(true);
    for (const unit of FREE_UNITS) {
      expect(jsonExport.backup.tables.goals.some((g) => g.unit === unit && g.unit_key === null)).toBe(true);
      expect(jsonExport.backup.tables.actions.some((a) => a.unit === unit && a.unit_key === null)).toBe(true);
    }

    // Verify UTF-8 BOM CSV export preserves every free unit verbatim
    const csvExport = await exportLocalCsv(db, { now, timezone: tz });
    expect(csvExport.csvText.startsWith('\uFEFF')).toBe(true);
    for (const unit of FREE_UNITS) {
      expect(csvExport.csvText).toContain(`,${unit},`);
    }
  });
});
