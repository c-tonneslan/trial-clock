import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'docs/', '*.zip', 'e2e/.profile/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, chrome: 'readonly' } },
  },
  {
    files: ['scripts/**', 'e2e/**', 'test/**', '*.config.*'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // page.evaluate() callbacks run in the browser or the service worker.
    files: ['e2e/**'],
    languageOptions: { globals: { ...globals.browser, chrome: 'readonly' } },
  },
  {
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.name='eval']", message: 'No eval: MV3 forbids remote or dynamic code.' },
        { selector: "NewExpression[callee.name='Function']", message: 'No new Function: MV3 forbids dynamic code.' },
        { selector: "CallExpression[callee.name='fetch']", message: 'Trial Clock makes no network requests.' },
        { selector: "NewExpression[callee.name='XMLHttpRequest']", message: 'Trial Clock makes no network requests.' },
        { selector: "NewExpression[callee.name='WebSocket']", message: 'Trial Clock makes no network requests.' },
        { selector: "CallExpression[callee.property.name='sendBeacon']", message: 'Trial Clock makes no network requests.' },
      ],
    },
  },
);
