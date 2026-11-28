import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * Rules shared by every workspace. Application code logs through the structured logger,
 * so `console` is an error everywhere except scripts and tests.
 */
const sharedRules = {
  'no-console': 'error',
  'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  eqeqeq: ['error', 'always'],
  'prefer-const': 'error',
  'no-var': 'error',
  'object-shorthand': 'error',
  'no-implicit-coercion': 'error',
  'no-warning-comments': ['error', { terms: ['todo', 'fixme', 'hack', 'xxx'], location: 'start' }],
};

/**
 * Domain modules talk to each other through services. Reaching into another module's
 * repository couples persistence details across boundaries, so it is rejected at lint time.
 */
const moduleBoundaryRule = {
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['../*/repository.js', '../../modules/*/repository.js'],
          message: 'Import the owning module service instead of another module repository.',
        },
      ],
    },
  ],
};

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/coverage-report/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'docs/**',
      'benchmarks/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: sharedRules,
  },
  {
    files: ['backend/src/modules/**/*.js'],
    rules: moduleBoundaryRule,
  },
  {
    files: ['frontend/src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...sharedRules,
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: ['frontend/public/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: { ...globals.browser },
    },
  },
  {
    files: [
      '**/tests/**/*.{js,mjs}',
      '**/test/**/*.{js,mjs}',
      '**/*.test.{js,mjs}',
      'scripts/**/*.{js,mjs}',
      '**/scripts/**/*.{js,mjs}',
    ],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
    rules: { 'no-console': 'off' },
  },
];
