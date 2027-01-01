import js from '@eslint/js';
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import functional from 'eslint-plugin-functional';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const shellFiles = ['src/lib/shell/**', 'src/routes/**', 'src/hooks*.ts'];
// The backend works on a database, so like the shell it is not held to the immutability rules.
const backendFiles = ['src/backend/**'];
const testFiles = ['**/*.test.ts', 'tests/**'];

export default defineConfig(
  {
    ignores: [
      '.svelte-kit/',
      'build/',
      '**/.wrangler/',
      '.cloudflare/',
      'node_modules/',
      'static/pdfjs/',
      '.claude/',
    ],
  },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...svelte.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: { allowDefaultProject: ['*.config.js', 'scripts/*.mjs'] },
        extraFileExtensions: ['.svelte'],
      },
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // Every rule is an error, never a warning.
    plugins: { functional, 'eslint-comments': eslintComments },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      // Immutability.
      'functional/immutable-data': 'error',
      'functional/prefer-immutable-types': [
        'error',
        {
          enforcement: 'None',
          ignoreInferredTypes: true,
          // Built-ins with no read-only form.
          ignoreTypePattern: ['^Date$', '^URLSearchParams$', '^CustomEvent'],
          parameters: { enforcement: 'ReadonlyShallow' },
        },
      ],
      'functional/type-declaration-immutability': [
        'error',
        {
          rules: [{ identifiers: '^.+$', immutability: 'ReadonlyShallow', comparator: 'AtLeast' }],
        },
      ],
      'functional/no-let': 'error',
      // Prova is never served under a base path, and every link is built in core/paths.ts, which a
      // test enforces, so wrapping each one in `resolve()` would add nothing.
      'svelte/no-navigation-without-resolve': 'off',
      // A reason is required on every disable comment.
      'eslint-comments/require-description': 'error',
      'eslint-comments/no-unlimited-disable': 'error',
      'eslint-comments/disable-enable-pair': 'error',
    },
  },
  {
    // These two need type information, which plain JavaScript files are linted without.
    files: ['**/*.js', '**/*.mjs'],
    rules: {
      'functional/prefer-immutable-types': 'off',
      'functional/type-declaration-immutability': 'off',
    },
  },
  {
    // Core never imports shell (or anything platform-specific).
    files: ['src/lib/core/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/shell/**', '**/routes/**'],
              message: 'Core must not import shell modules.',
            },
            {
              group: ['effect', 'effect/*', '$app/*'],
              message: 'Core logic stays plain: no Effect or I/O libraries.',
            },
          ],
        },
      ],
    },
  },
  {
    // The backend's rules know no host: only hosts/ may touch Cloudflare or Node. See ADR 0005.
    files: backendFiles,
    ignores: ['src/backend/hosts/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'cloudflare:*',
                '@cloudflare/*',
                'node:*',
                '@effect/sql-sqlite-*',
                '**/hosts/**',
              ],
              message: 'Only src/backend/hosts may use what a host provides.',
            },
            {
              group: ['**/shell/**', '**/routes/**', '$app/*', '@sveltejs/*'],
              message: 'The backend does not depend on the app.',
            },
          ],
        },
      ],
    },
  },
  {
    // The app and its core reach the backend only through its client, and use nothing of Cloudflare's.
    files: ['src/lib/**', 'src/routes/**', 'src/hooks*.ts'],
    ignores: ['src/lib/shell/hosts/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportDeclaration[source.value=/backend\\u002F(hosts|methods|migrations|database|dispatch)/]',
          message: 'Call the backend through src/backend/client.ts.',
        },
        {
          selector: 'ImportDeclaration[source.value=/^(cloudflare:|@cloudflare\\u002F)/]',
          message: 'Only host modules may use Cloudflare.',
        },
      ],
    },
  },
  {
    // Immutability is relaxed in the shell, in components ($state), in scripts and in tests.
    files: [
      ...shellFiles,
      ...backendFiles,
      ...testFiles,
      'scripts/**/*.ts',
      '**/*.svelte',
      '**/*.svelte.ts',
      '*.config.*',
    ],
    rules: {
      'functional/immutable-data': 'off',
      'functional/no-let': 'off',
      'functional/prefer-immutable-types': 'off',
      'functional/type-declaration-immutability': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
    },
  },
  {
    files: testFiles,
    rules: { '@typescript-eslint/no-unsafe-member-access': 'off' },
  },
);
