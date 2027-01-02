import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import { mirrorGuardsPlugin } from './eslint-rules/mirror-guards.mjs';

const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'out/**',
      'android/**',
      '.capacitor-build-stash/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'docs/legacy-mvp/**',
      'next-env.d.ts',
    ],
  },
  ...nextVitals,
  ...nextTs,
  {
    plugins: {
      mirror: mirrorGuardsPlugin,
    },
  },
  {
    files: ['lib/calc/**/*.{ts,tsx}'],
    rules: {
      'mirror/calc-purity': 'error',
      'mirror/security-guards': 'error',
    },
  },
  {
    files: ['lib/calc/points.ts', 'lib/calc/ratio.ts'],
    rules: {
      'mirror/security-guards': ['error', { forbidMathMin: true }],
    },
  },
  {
    files: ['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}'],
    rules: {
      'mirror/no-domain-math-in-ui': 'error',
      'mirror/no-hardcoded-jsx-text': 'error',
      'mirror/security-guards': 'error',
    },
  },
  {
    // ADR-13 #3: app/global-error.tsx renders outside NextIntlClientProvider
    files: ['app/global-error.tsx'],
    rules: {
      'mirror/no-hardcoded-jsx-text': 'off',
    },
  },
  {
    files: ['lib/**/*.{ts,tsx}', 'proxy.ts'],
    rules: {
      'mirror/security-guards': 'error',
    },
  },
];

export default eslintConfig;
