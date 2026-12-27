import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { mirrorGuardsPlugin } from '@/eslint-rules/mirror-guards.mjs';

function lintCode(
  code: string,
  filename: string,
  rules: Record<string, unknown>,
) {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        files: ['**/*.{js,jsx,mjs}'],
        languageOptions: {
          ecmaVersion: 'latest',
          sourceType: 'module',
          parserOptions: {
            ecmaFeatures: { jsx: true },
          },
        },
        plugins: {
          mirror: mirrorGuardsPlugin as never,
        },
        rules: rules as never,
      },
    ],
    { filename },
  );
}

describe('ESLint custom guard rules (ADR-17 negative & positive proof)', () => {
  describe('mirror/calc-purity', () => {
    const rules = { 'mirror/calc-purity': 'error' };

    it('rejects react import, Date.now(), zero-arg new Date(), and window access', () => {
      const bad = `
        import React from 'react';
        export function badCalc() {
          const a = Date.now();
          const b = new Date();
          return window.innerWidth + a + b.getTime();
        }
      `;
      const messages = lintCode(bad, 'lib/calc/sample.js', rules);
      expect(messages.length).toBeGreaterThanOrEqual(4);
      expect(messages.some((m) => m.message.includes('react'))).toBe(true);
      expect(messages.some((m) => m.message.includes('Date.now'))).toBe(true);
      expect(messages.some((m) => m.message.includes('new Date()'))).toBe(true);
      expect(messages.some((m) => m.message.includes('window'))).toBe(true);
    });

    it('accepts pure calculation code with explicit Date arguments', () => {
      const good = `
        export function pureAdd(a, b, iso) {
          const d = new Date(iso + 'T12:00:00Z');
          return a + b + d.getUTCDate();
        }
      `;
      const messages = lintCode(good, 'lib/calc/sample.js', rules);
      expect(messages).toHaveLength(0);
    });
  });

  describe('mirror/no-domain-math-in-ui', () => {
    const rules = { 'mirror/no-domain-math-in-ui': 'error' };

    it('rejects domain arithmetic and Math.* in UI components', () => {
      const bad = `
        export function Card({ qty, weight, total, done }) {
          const pct = Math.round((done / total) * 100);
          return <div>{qty * weight}{pct}</div>;
        }
      `;
      const messages = lintCode(bad, 'components/Card.jsx', rules);
      expect(messages.length).toBeGreaterThanOrEqual(3);
    });

    it('allows array index + 1, CSS className, inline style layout, and pure SVG geometry', () => {
      const good = `
        export function Chart({ i, width }) {
          const next = i + 1;
          const half = width / 2;
          return (
            <div className="w-1/2" style={{ width: (i * 12) + 'px' }}>
              <svg viewBox="0 0 100 100">
                <rect width={width / 2} x={half} data-next={next} />
              </svg>
            </div>
          );
        }
      `;
      const messages = lintCode(good, 'components/Chart.jsx', rules);
      expect(messages).toHaveLength(0);
    });
  });

  describe('mirror/no-hardcoded-jsx-text', () => {
    const rules = { 'mirror/no-hardcoded-jsx-text': 'error' };

    it('rejects hardcoded Arabic/English JSX text and user-visible attributes', () => {
      const bad = `
        export function Bad() {
          return (
            <div>
              <h1>مرحبًا</h1>
              <input placeholder="Search goals" aria-label="بحث" />
              <span>{"Save"}</span>
            </div>
          );
        }
      `;
      const messages = lintCode(bad, 'app/page.jsx', rules);
      expect(messages.length).toBeGreaterThanOrEqual(4);
    });

    it('allows translations, technical attributes, and non-letter separators', () => {
      const good = `
        export function Good({ t, value }) {
          return (
            <div dir="rtl" role="region" aria-hidden="false" className="p-4 text-start" data-testid="card">
              <h1>{t('title')}</h1>
              <input placeholder={t('search')} aria-label={t('searchLabel')} />
              <span>{value}{' · '}{t('unit')}</span>
            </div>
          );
        }
      `;
      const messages = lintCode(good, 'app/page.jsx', rules);
      expect(messages).toHaveLength(0);
    });
  });

  describe('mirror/security-guards', () => {
    const rules = {
      'mirror/security-guards': ['error', { forbidMathMin: true }],
    };

    it('rejects dangerouslySetInnerHTML, eval, new Function, service key, UTC date slice, and Math.min', () => {
      const bad = `
        export function Unsafe(html, d) {
          const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
          const day = d.toISOString().slice(0, 10);
          const fn = new Function('return 1');
          const capped = Math.min(10, 5);
          eval('1+1');
          return <div dangerouslySetInnerHTML={{ __html: html + k + day + fn() + capped }} />;
        }
      `;
      const messages = lintCode(bad, 'app/Unsafe.jsx', rules);
      expect(messages.length).toBeGreaterThanOrEqual(6);
    });

    it('accepts safe code without forbidden APIs', () => {
      const good = `
        export function Safe({ text, value }) {
          return <div>{text}{Math.max(0, value)}</div>;
        }
      `;
      const messages = lintCode(good, 'app/Safe.jsx', rules);
      expect(messages).toHaveLength(0);
    });
  });
});
