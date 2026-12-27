export interface ManifestEntry {
  section: string;
  label: string;
  minTests: number;
}

export interface RuleQuote {
  section: string;
  quote: string;
}

/**
 * Mandatory specification sections from docs/spec-ar-v1.15.md verified by tests/rules/doc.test.ts.
 */
export const SPEC_MANIFEST: readonly ManifestEntry[] = [
  { section: '3.4', label: 'Append-only log ledger', minTests: 2 },
  { section: '3.5', label: 'Day marks and action exceptions', minTests: 2 },
  { section: '4.2', label: 'Duration units and 4-decimal precision', minTests: 1 },
  { section: '4.3', label: 'Stages metric', minTests: 1 },
  { section: '7.2', label: 'Goal completion percentage (uncapped)', minTests: 3 },
  { section: '7.3', label: 'Goal remaining and overflow', minTests: 1 },
  { section: '7.4', label: 'Time remaining to deadline', minTests: 1 },
  { section: '7.5', label: 'Arrival rate (division from first log, 7-day threshold)', minTests: 3 },
  { section: '7.6', label: 'Weekly points, adjusted quota, snapshots, no cap', minTests: 4 },
  { section: '7.7', label: 'Consistency (full daily quota, weighted, weekly_count)', minTests: 3 },
  { section: '7.8', label: 'Three separated streaks by recurrence', minTests: 3 },
  { section: '7.9', label: 'Parent and child goals aggregation', minTests: 2 },
  { section: '7.10', label: 'Local day and explicit IANA timezone', minTests: 1 },
  { section: '7.12', label: 'Action-goal link windows and standalone actions', minTests: 2 },
  { section: '7.13', label: 'Three separated indicators', minTests: 1 },
  { section: '8.3', label: 'Struggling habit inline prompt (<50% x 3 weeks)', minTests: 2 },
  { section: '8.4', label: 'Obstacles log (all 5 reasons, neutral stats)', minTests: 2 },
  { section: '10.9', label: 'Cancelled stages denominator rule (ADR-01)', minTests: 2 },
  { section: '10.15', label: 'Non-daily recurrences', minTests: 1 },
  { section: '10.24', label: 'Parent with no united children', minTests: 1 },
  { section: '10.25', label: 'Per-action exceptions and no double deduction', minTests: 1 },
  { section: '12.5', label: 'Weekly score with negative deductions and floor 0', minTests: 2 },
  { section: '12.6', label: 'Negative habit clean streak and recording coverage', minTests: 2 },
] as const;

export function ruleTestName(section: string, title: string): string {
  return `§${section}: ${title}`;
}
