// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { FIRST_PERMITS, isScreenAction, readPermits } from '../permits'
import { READ_WEB_PAGE } from '@/lib/copilot/outside-text'

const SRC = join(import.meta.dir, '../../..')

/** Where a screen publishes what the assistant may do on it. */
const PUBLISHERS = [
  'components/web-panel/use-page-for-assistant.ts',
  'lib/assistant-core/built-in-surfaces.tsx',
  'lib/assistant-core/workspace-authoring-tools.ts',
  'lib/layout/board-actions.ts',
  'lib/layout/layout-assistant-surface.tsx',
]

/** Known, and not for an agent from outside. */
const KEPT_BACK = [
  // Replaces a whole board, and the assistant shows a card first.
  'apply_board_layout',
  'delete_workspace',
  // The words of a website somebody is signed in to.
  READ_WEB_PAGE,
]

describe('what a screen offers', () => {
  test('is offered to an agent, or kept back on purpose', () => {
    const published = PUBLISHERS.flatMap((file) =>
      [
        ...readFileSync(join(SRC, file), 'utf8')
          .replace('READ_WEB_PAGE,', `'${READ_WEB_PAGE}',`)
          .matchAll(/name: '(\w+_\w+)'/g),
      ].map(([, name]) => name),
    )
    expect(published.length).toBeGreaterThan(10)
    expect(
      published.filter((name) => !isScreenAction({ name })).sort(),
    ).toEqual(KEPT_BACK)
  })

  test('is known here wherever it is published', () => {
    // A new file that publishes actions joins the list above.
    const glob = new Bun.Glob('**/*.{ts,tsx}')
    const files = [...glob.scanSync(SRC)].filter(
      (file) =>
        !file.includes('__tests__') &&
        /useAssistantSurface\(/.test(readFileSync(join(SRC, file), 'utf8')) &&
        /getActions:/.test(readFileSync(join(SRC, file), 'utf8')),
    )
    expect(files.sort()).toEqual([
      'components/web-panel/use-page-for-assistant.ts',
      'lib/assistant-core/built-in-surfaces.tsx',
      // Hands on what `workspace-authoring-tools.ts` builds.
      'lib/assistant-core/use-assistant-surface.ts',
      'lib/assistant-core/workspace-authoring-surface.tsx',
      'lib/layout/layout-assistant-surface.tsx',
    ])
  })
})

test('a new agent reads and draws, and asks for nothing', () => {
  expect(FIRST_PERMITS).toEqual(['look', 'screen'])
})

test('looking cannot be switched off, and unknown words switch nothing on', () => {
  expect(readPermits([])).toEqual(['look'])
  expect(readPermits('orders')).toEqual(['look'])
  expect(readPermits(['orders', 'admin', 'look'])).toEqual(['look', 'orders'])
})
