// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The invariant a memecoin pane's loading state rests on, read off the source.
 *
 * `SkeletonStatus` is a screen-reader line and nothing else. Every one of these
 * panes rendered it ALONE for a release, which meant a loading pane drew an
 * empty rectangle: the same shape the board uses for "nothing is minting", so a
 * working board looked like a failed one and then rebuilt itself under the
 * reader when the rows landed. Nothing about that is visible in a type error or
 * a runtime warning, and it reproduces only against a cold, slow feed.
 *
 * The other half is geometry. The ghosts stand in for cells whose widths are
 * measured constants, and a ghost that hardcodes its own copy of one drifts the
 * moment the real cell changes: an auto-layout table takes its column widths
 * from its content, so the column jumps the instant the first real row lands.
 *
 * If you are here because this failed: give the pane a skeleton (see
 * `memecoin-skeletons.tsx`), or import the width rather than retyping it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

const DIR = join(import.meta.dir, '..')

const read = (file: string): string =>
  readFileSync(join(DIR, file), 'utf8').replaceAll('\r\n', '\n')

/** Every file here that renders a pane with a loading state of its own. */
const PANES = ['launchpad-column-pane.tsx', 'memecoin-token-panes.tsx']

describe('memecoin loading states', () => {
  for (const file of PANES) {
    test(`${file} draws a skeleton, not just the screen-reader line`, () => {
      const source = read(file)
      expect(source).toContain('SkeletonStatus')
      expect(source).toContain('memecoin-skeletons')
    })
  }

  test('the columns keep their heading and order while loading', () => {
    // Both are furniture rather than data, so they are known from the first
    // frame. Gating them on rows arriving is what made the pane rebuild itself
    // instead of filling in.
    const source = read('launchpad-column-pane.tsx')
    expect(source).toMatch(/\n {6}\{!tabbed && <ColumnTitle\s/)
    expect(source).toMatch(/\n {6}<SortLine\s/)
    expect(source).toMatch(/<LaunchpadGhostRows\s+stage=\{stage\}/)
  })

  test('a waiting row stands in the grid of a real one', () => {
    const grids = (file: string) => read(file).match(/grid-cols-\[44px[^\s']+/g)
    expect(grids('launchpad-row.tsx')).toHaveLength(2)
    expect(grids('memecoin-skeletons.tsx')).toEqual(grids('launchpad-row.tsx'))
  })

  test('the ghosts are sized to the pane and fade out at its bottom', () => {
    // A fixed row count drew a block of placeholders across the top of a
    // full-height column and stopped, which reads as a column that has
    // answered and found sixteen rows. The count is measured now, and the
    // stack is masked at the bottom so wherever it ends is a list running out
    // of sight rather than a hard edge.
    const pane = read('launchpad-column-pane.tsx')
    expect(pane).toContain('useGhostRowCount(scrollRef, isLoading)')
    expect(pane).toContain('rows={ghostRows}')
    expect(pane).toContain('skeleton-fade')
    // The sweep depth and the mask read the same number. Two copies drift, and
    // the seam where the highlight stops comes back mid-pane.
    expect(pane).toContain('--skeleton-fade-start')
    expect(pane).toContain('GHOST_FADE_START')
    const skeletons = read('memecoin-skeletons.tsx')
    expect(skeletons).toContain('export const GHOST_FADE_START')
    expect(skeletons).toContain('const GHOST_SWEEP_DEPTH = GHOST_FADE_START')
  })

  test('each token pane passes its OWN shape to the frame', () => {
    // One generic placeholder for a list of stats AND a four-row table reflows
    // whichever of the two it guessed wrong.
    const source = read('memecoin-token-panes.tsx')
    expect(source.match(/skeleton=\{/g) ?? []).toHaveLength(3)
  })

  test('the flow table waits in the row it will have', () => {
    // One row component for both, so the columns cannot move when the first
    // numbers land.
    expect(read('memecoin-skeletons.tsx')).toContain('<FlowRow')
    expect(read('memecoin-token-panes.tsx')).toContain('<FlowRow')
  })

  test('the number Token Stats leads with has one size, ghost or not', () => {
    expect(read('memecoin-skeletons.tsx')).toContain('STATS_LEAD')
    expect(read('memecoin-token-panes.tsx')).toContain('STATS_LEAD')
  })
})
