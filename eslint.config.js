// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'
import reactHooks from 'eslint-plugin-react-hooks'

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
      'apps/registry/static/**',
      'apps/desktop/src-tauri/target/**',
      'apps/desktop/src-tauri/gen/**',
      // design-sync tooling + its (gitignored) build artifacts — preview
      // fixtures and scripts that live outside every package tsconfig.
      '.design-sync/**',
      'ds-bundle/**',
      'packages/ui/.ds-tmp/**',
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
    // scripts, config files, and test files (tests are excluded from the
    // package tsconfigs). tsconfig.eslint.json covers the repo for linting
    // purposes only, except the two apps that import through `@/`: one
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
