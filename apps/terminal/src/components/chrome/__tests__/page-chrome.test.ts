// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The page vocabulary is a copy of the board's geometry, and a copy drifts.
 *
 * `page-chrome.ts` exists so Bots, Indicators, Notifications and Workflows land
 * their columns on the same pixel a workspace lands its own. Nothing enforces
 * that at runtime: change the board's inset from 10px to 12px and the pages
 * keep their 10px, the two surfaces stop lining up, and the only symptom is
 * that the product looks slightly wrong in a way nobody can name.
 *
 * So the numbers are asserted against their source rather than restated. If
 * you are here because this failed, you changed one of the two and not the
 * other. Change both.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import {
  PAGE_COLUMN,
  PAGE_COLUMN_FLUSH,
  PAGE_GROUND,
  PAGE_RULE,
} from '../page-chrome'
import {
  RAIL_ITEM,
  RAIL_ITEM_ON,
  RAIL_SEPARATOR,
  sectionFill,
} from '../rail-chrome'
import { HEADER_CHIP } from '../header-chrome'
import { COLUMN_PAD } from '@/components/layout/board/geometry'

const SRC = join(import.meta.dir, '..', '..', '..')
const read = (...parts: Array<string>) =>
  readFileSync(join(SRC, ...parts), 'utf8')

describe('page chrome tracks board chrome', () => {
  test('a page insets its ground exactly as a board does', () => {
    const shell = read('components', 'layout', 'layout-shell.tsx')
    const board = /const BOARD =\s*'([^']*)'/.exec(shell)?.[1]
    expect(board).toBeTruthy()

    // Inset on the right and below only: the columns hang off the bar and
    // the rail.
    for (const utility of ['pr-2.5', 'pb-2.5']) {
      expect(board).toContain(utility)
      expect(PAGE_GROUND).toContain(utility)
    }
    // And neither paints the ground. The shell does, once, so that the
    // assistant can light it from behind.
    for (const utility of ['pt-', 'pl-', 'px-', 'bg-']) {
      expect(board).not.toContain(utility)
      expect(PAGE_GROUND).not.toContain(utility)
    }
  })

  test('a page column is the same surface as a board column', () => {
    const board = read('components', 'layout', 'board', 'board.tsx')
    const surface = /className="(board-card [^"]*)"/.exec(board)?.[1]
    expect(surface).toBeTruthy()

    for (const utility of ['rounded-board', 'bg-card']) {
      expect(surface).toContain(utility)
      expect(PAGE_COLUMN).toContain(utility)
    }
    // The board places its panels itself, so there the padding is a number.
    expect(PAGE_COLUMN).toContain('p-3')
    expect(COLUMN_PAD).toBe(12)
    // The flush variant is the same card without the padding, for content
    // that reaches its own edges.
    expect(PAGE_COLUMN_FLUSH).toContain('rounded-board')
    expect(PAGE_COLUMN_FLUSH).toContain('bg-card')
    expect(PAGE_COLUMN_FLUSH).not.toContain('p-3')

    // Neither ever draws an edge of its own. The fill is the edge.
    expect(surface).not.toMatch(/\bborder\b/)
    expect(PAGE_COLUMN).not.toMatch(/\bborder\b/)
  })

  test('every line in the frame is the one line the board draws', () => {
    expect(PAGE_RULE).toContain('bg-(--pane-rule)')
    expect(RAIL_SEPARATOR).toContain('bg-(--pane-rule)')

    const board = read('components', 'layout', 'board', 'board.css')
    expect(board).toContain('var(--pane-rule)')
  })

  test('a rail item has the shape of a top-bar chip', () => {
    expect(HEADER_CHIP).toContain('bg-card')
    expect(HEADER_CHIP).toContain('rounded-chip')
    for (const item of [RAIL_ITEM, RAIL_ITEM_ON]) {
      expect(item).toContain('rounded-chip')
      // The current one keeps the box of the others, so nothing on the rail
      // moves when you change page.
      expect(item).toContain('size-9')
    }
  })

  test('where you are is a solid block in its own colour', () => {
    const sections = [
      'pairs',
      'research',
      'notifications',
      'workflows',
      'indicators',
      'bots',
      'accounts',
      'plugins',
      'workspaces',
      'workspace-store',
    ] as const
    // The hues are declared once, out with the asset-class ones, so a theme
    // cannot repaint what the rail spent a session teaching.
    const tokens = readFileSync(
      join(
        SRC,
        '..',
        '..',
        '..',
        'packages',
        'design-system',
        'src',
        'styles',
        'tokens.css',
      ),
      'utf8',
    )
    for (const id of sections) {
      expect(sectionFill(id)).toBe(`bg-(--section-${id}) text-ink`)
      expect(tokens).toContain(`--section-${id}:`)
    }
    // Every destination names a hue, and no two sections share one.
    expect(new Set(sections.map((id) => sectionFill(id))).size).toBe(
      sections.length,
    )
    // At rest a mark has no fill of its own to compete with that block.
    expect(RAIL_ITEM).toContain('bg-transparent')
  })

  test('charts wears the colour of what you are trading', () => {
    expect(sectionFill('charts', 'perp')).not.toBe(
      sectionFill('charts', 'spot'),
    )
    expect(sectionFill('charts')).toBe(sectionFill('charts', 'spot'))
  })
})
