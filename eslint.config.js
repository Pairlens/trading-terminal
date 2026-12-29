// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'
import reactHooks from 'eslint-plugin-react-hooks'

// What may import what in the terminal: CLAUDE.md, "Key Architectural
// Boundaries".
//
// `regex` and not `group`, so `@/components/x` and `../../components/x` are
// the same thing to it. A type is let through everywhere: it is gone before
// anything runs. So is `import()`: a provider that hands out panels loads
// them that way, when one is opened.
const DRAWS = {
  regex: '^(@|(\\.\\./)*\\.\\.)/(components|routes|mobile)/',
  allowTypeImports: true,
  message:
    'Code in lib, stores and hooks may not need something that draws. Move the part both need to lib.',
}
const HOOKS = {
  // `usePersistedState` is how a setting is read, wherever the setting lives.
  regex: '^(@|(\\.\\./)*\\.\\.)/hooks/(?!use-persisted-state$)',
  allowTypeImports: true,
  message:
    'Plain code in lib and stores may not need a hook. Move the constant or the function out of the hook, to lib.',
}
const BUN_AND_NODE = {
  regex: '^(node:|bun(:|$))',
  message: 'This runs in a browser: Bun and Node are only there in tests.',
}

const OF_PAIRLENS = {
  regex: '^@pairlens/',
  message:
    'The exchange library stands on its own: whoever uses it hands in what it needs.',
}

/** Everything that is only run by Bun, on a computer. */
const NOT_IN_A_BROWSER = [
  '**/__tests__/**',
  '**/*.test.*',
  '**/test-utils/**',
  '**/scripts/**',
  '**/*.config.*',
]

export default [
  {
    ignores: [
      '**/routeTree.gen.ts',
      '**/.output/**',
      '**/.astro/**',
      'apps/terminal/public/_sdk/**',
      // Pyodide runtime assets staged by apps/terminal/scripts/copy-pyodide.ts
      'apps/terminal/public/_pyodide/**',
      // Plain browser scripts served as-is next to their page (no build step,
      // outside every tsconfig); tested by
      // src/lib/sign-in-check/__tests__/bridge.test.ts and
      // src/lib/__tests__/referral.test.ts.
      'apps/terminal/public/turnstile-bridge.js',
      'apps/terminal/public/go.js',
      // What the Web panel runs in a page: whole scripts that Rust includes as
      // text (apps/desktop/src-tauri/src/web_panel.rs).
      'apps/desktop/src-tauri/src/web_panel/*.js',
      'apps/registry/static/**',
      'apps/desktop/src-tauri/target/**',
      'apps/desktop/src-tauri/gen/**',
      'documents/**',
      // Design handoff bundles: HTML prototypes + prototype runtime, reference
      // material only — never production code.
      'design_handoff*/**',
      '.gitnexus/**',
      '.claude/**',
      '.agents/**',
    ],
  },
  ...tanstackConfig,
  {
    // The tanstack preset uses `project: true` (nearest-tsconfig lookup),
    // which can't parse files outside any package tsconfig `include` —
    // scripts and config files. tsconfig.eslint.json covers the repo for
    // linting purposes only, except the two apps that import through `@/`: one
    // program can map `@/*` to only one `src`, and both apps have a
    // `@/lib/legal`. Each gets its own lint tsconfig with its own alias,
    // and a file is checked by the first program here that includes it.
    // Without that, every `@/` import read as an error type, and the
    // type-aware rules judged the terminal blind.
    languageOptions: {
      parserOptions: {
        project: [
          './tsconfig.eslint.json',
          './apps/terminal/tsconfig.eslint.json',
          './apps/marketing/tsconfig.eslint.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.tsx', '**/*.ts'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Hook-call placement bugs are unconditional correctness errors.
      'react-hooks/rules-of-hooks': 'error',
      // Deliberately off: this codebase's render-perf invariants rely on
      // intentionally omitted deps (per-tick values flow through refs, not
      // effect re-runs). The intentional omissions are documented with
      // comments at each hook site.
      'react-hooks/exhaustive-deps': 'off',
    },
  },
  {
    // The type checker reads our tests, so it knows Bun, and then it knows Bun
    // in every file. What a browser has not got is refused here instead.
    files: ['apps/terminal/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
    ignores: [...NOT_IN_A_BROWSER, 'packages/create-pairlens-plugin/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['Bun', 'Buffer', 'process', 'require', 'global'].map((name) => ({
          name,
          message: BUN_AND_NODE.message,
        })),
      ],
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [BUN_AND_NODE] },
      ],
    },
  },
  {
    files: ['packages/exchange-connectors/src/**/*.ts'],
    ignores: NOT_IN_A_BROWSER,
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [BUN_AND_NODE, OF_PAIRLENS] },
      ],
    },
  },
  {
    files: ['apps/terminal/src/{lib,stores,hooks}/**/*.{ts,tsx}'],
    ignores: [
      ...NOT_IN_A_BROWSER,
      // Providers that put something of their own on screen, and the toasts.
      // Do not add to this list: a new one belongs in components.
      'apps/terminal/src/lib/pairlens-provider.tsx',
      'apps/terminal/src/lib/watchlists-provider.tsx',
      'apps/terminal/src/lib/chart-terminal-context.tsx',
      'apps/terminal/src/lib/layout/context.tsx',
      'apps/terminal/src/lib/messages/order-messages.tsx',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [BUN_AND_NODE, DRAWS] },
      ],
    },
  },
  {
    // A `.tsx` file and a `use-*` file are React themselves.
    files: ['apps/terminal/src/{lib,stores}/**/*.ts'],
    ignores: [...NOT_IN_A_BROWSER, '**/use-*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [BUN_AND_NODE, DRAWS, HOOKS] },
      ],
    },
  },
  {
    settings: {
      // @tanstack/eslint-config 0.5 classifies `@/` imports as "internal",
      // which sorts them above parent, sibling and type imports. This repo
      // has always kept them last, and adopting the new order would reorder
      // imports in 606 files (1,313 findings) for no behavioural reason. A
      // pattern that matches nothing restores the previous grouping.
      'import-x/internal-regex': '^(?!)',
    },
    rules: {
      // Deliberately off: since ESLint 10 this reports the name of a function
      // expression anywhere inside a variable's initializer, so every
      // `const Row = memo(function Row(...))` is a "shadow". That idiom is
      // how memoized components keep their name in React DevTools, and it
      // was all 92 findings when the rule changed: none were real shadows.
      'no-shadow': 'off',
      // Deliberately off: exchange/aggregator data is typed optimistically,
      // and in a real-money terminal the "unnecessary" runtime guards this
      // rule wants removed are intentional defense in depth.
      '@typescript-eslint/no-unnecessary-condition': 'off',
      // Deliberately off: plugin capability handlers and adapter interfaces
      // are promise-shaped by contract, so async-without-await is the
      // required implementation shape here, not an accident.
      '@typescript-eslint/require-await': 'off',
    },
  },
]
