import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { type ManifestEntry, type RuleQuote, SPEC_MANIFEST } from './manifest';

const SPEC_PATH = path.resolve(process.cwd(), 'docs/spec-ar-v1.15.md');
const CALC_DIR = path.resolve(process.cwd(), 'lib/calc');
const RULES_DIR = path.resolve(process.cwd(), 'tests/rules');

const RULE_TEST_FILES = [
  'ledger-and-date.test.ts',
  'ratio-and-stages.test.ts',
  'points-and-negatives.test.ts',
  'streak-consistency-rate-stalled-obstacles.test.ts',
] as const;

/** Normalizes line endings and whitespace runs without altering Arabic/Latin words (ADR-13 #6). */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts `{ section: '...', quote: '...' }` entries from rule test source files
 * without importing the `.test.ts` modules (which would register their suites twice).
 */
export function extractQuotesFromRuleFiles(rulesDir: string): RuleQuote[] {
  const quotes: RuleQuote[] = [];
  const entryRe =
    /\{\s*section:\s*'([^']+)'\s*,\s*quote:\s*'([^']+)'\s*,?\s*\}/g;

  for (const filename of RULE_TEST_FILES) {
    const source = fs.readFileSync(path.join(rulesDir, filename), 'utf8');
    let match: RegExpExecArray | null;
    while ((match = entryRe.exec(source)) !== null) {
      if (match[1] && match[2]) {
        quotes.push({ section: match[1], quote: match[2] });
      }
    }
  }

  return quotes;
}

/** Parses numbered sections (## N., ### N.M) from spec markdown, keeping nested #### blocks inside their parent section. */
export function parseSpecSections(markdown: string): Map<string, string> {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const sections = new Map<string, string>();
  const headingRe = /^#{2,3}\s+(\d+(?:\.\d+)?)\b/;

  let currentSection: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (currentSection !== null) {
      const prev = sections.get(currentSection);
      const body = buffer.join('\n');
      sections.set(currentSection, prev ? `${prev}\n${body}` : body);
    }
  };

  for (const line of lines) {
    const m = headingRe.exec(line);
    if (m && m[1]) {
      flush();
      currentSection = m[1];
      buffer = [line];
    } else if (currentSection !== null) {
      buffer.push(line);
    }
  }
  flush();

  return sections;
}

export function verifyDocQuotes(
  specMarkdown: string,
  quotes: readonly RuleQuote[],
  manifest: readonly ManifestEntry[],
): { verifiedCount: number; sectionsCovered: number } {
  const sections = parseSpecSections(specMarkdown);
  const countsBySection = new Map<string, number>();

  for (const item of quotes) {
    const rawSection = sections.get(item.section);
    if (!rawSection) {
      throw new Error(
        `Rule test references non-existent section §${item.section} in docs/spec-ar-v1.15.md`,
      );
    }
    const normalizedSection = normalizeWhitespace(rawSection);
    const normalizedQuote = normalizeWhitespace(item.quote);
    if (!normalizedSection.includes(normalizedQuote)) {
      throw new Error(
        `Quote not found verbatim in §${item.section}: "${item.quote}"`,
      );
    }
    countsBySection.set(
      item.section,
      (countsBySection.get(item.section) ?? 0) + 1,
    );
  }

  for (const entry of manifest) {
    const actual = countsBySection.get(entry.section) ?? 0;
    if (actual < entry.minTests) {
      throw new Error(
        `Section §${entry.section} (${entry.label}) requires >= ${entry.minTests} cited rule quote(s), found ${actual}`,
      );
    }
  }

  return {
    verifiedCount: quotes.length,
    sectionsCovered: countsBySection.size,
  };
}

describe('Spec-reading rule verification (doc.test.ts — ADR-13 #6)', () => {
  const specMarkdown = fs.readFileSync(SPEC_PATH, 'utf8');
  const allRuleQuotes = extractQuotesFromRuleFiles(RULES_DIR);

  it('verifies every rule test quote verbatim inside its exact section of docs/spec-ar-v1.15.md and covers every manifest section', () => {
    expect(allRuleQuotes.length).toBeGreaterThanOrEqual(40);
    const result = verifyDocQuotes(specMarkdown, allRuleQuotes, SPEC_MANIFEST);
    expect(result.verifiedCount).toBe(allRuleQuotes.length);
    expect(result.sectionsCovered).toBeGreaterThanOrEqual(SPEC_MANIFEST.length);
  });

  it('counter-test (in-memory only): mutating one word in spec text MUST fail verification without touching disk', () => {
    const targetPhrase = 'لا سقف عند الحصة';
    expect(specMarkdown).toContain(targetPhrase);
    const mutatedInMemory = specMarkdown.replace(
      targetPhrase,
      'يوجد سقف عند الحصة',
    );
    expect(() =>
      verifyDocQuotes(mutatedInMemory, allRuleQuotes, SPEC_MANIFEST),
    ).toThrow(/Quote not found verbatim in §7\.6/);
  });

  it('rejects any rule test pointing to a non-existent spec section', () => {
    expect(() =>
      verifyDocQuotes(
        specMarkdown,
        [{ section: '99.9', quote: 'anything' }],
        [],
      ),
    ).toThrow(/non-existent section §99\.9/);
  });

  it('guards against Math.min cap in lib/calc/points.ts and lib/calc/ratio.ts and enforces pure lib/calc imports', () => {
    const pointsSource = fs.readFileSync(path.join(CALC_DIR, 'points.ts'), 'utf8');
    const ratioSource = fs.readFileSync(path.join(CALC_DIR, 'ratio.ts'), 'utf8');
    expect(pointsSource).not.toMatch(/\bMath\.min\s*\(/);
    expect(ratioSource).not.toMatch(/\bMath\.min\s*\(/);

    const calcFiles = fs
      .readdirSync(CALC_DIR)
      .filter((f) => f.endsWith('.ts'));
    expect(calcFiles).toHaveLength(15);

    for (const file of calcFiles) {
      const src = fs.readFileSync(path.join(CALC_DIR, file), 'utf8');
      expect(src, `${file} must not import React/Next/Supabase/Dexie`).not.toMatch(
        /from\s+['"](react|react-dom|next|@supabase\/supabase-js|@supabase\/ssr|dexie)/,
      );
      expect(src, `${file} must not call Date.now()`).not.toMatch(/\bDate\.now\s*\(/);
      expect(src, `${file} must not slice UTC toISOString`).not.toMatch(
        /\.toISOString\(\)\.(slice|substring|split)/,
      );
    }
  });
});
