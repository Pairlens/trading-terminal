// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where every line of the results stands.
 *
 * Lines are placed by hand rather than by the browser because the block that
 * marks the current one has to know its height before it moves there, and has
 * to round the corner it meets the preview with.
 */
import { resultKey } from './result-look'
import type { ResultGroup } from './omni-search-types'
import type { SearchResult } from './result-look'

export const ROW_HEIGHT = 46
export const HEADING_HEIGHT = 32
const GROUP_GAP = 6

/** `ResultGroup`, or the one line that hands the words to the assistant. */
export type SearchGroup = Omit<ResultGroup, 'results' | 'category'> & {
  category?: ResultGroup['category']
  results: Array<SearchResult>
}

export type PlacedRow = {
  key: string
  result: SearchResult
  y: number
  /** The first of its group: its heading is part of what must be in view. */
  first: boolean
  /** Found by someone beyond this device, after the list was drawn. */
  late: boolean
}

export type PlacedHeading = { key: string; group: SearchGroup; y: number }

export type SearchLayout = {
  headings: Array<PlacedHeading>
  rows: Array<PlacedRow>
  height: number
}

export function placeResults(groups: Array<SearchGroup>): SearchLayout {
  const headings: Array<PlacedHeading> = []
  const rows: Array<PlacedRow> = []
  const seen = new Set<string>()
  let y = 0
  for (const group of groups) {
    headings.push({
      key: group.source ?? group.category ?? group.label,
      group,
      y,
    })
    y += HEADING_HEIGHT
    group.results.forEach((result, i) => {
      const key = resultKey(result)
      // Two rows with one key would be one row for the keyboard.
      if (seen.has(key)) return
      seen.add(key)
      rows.push({
        key,
        result,
        y,
        first: i === 0,
        late: group.source !== undefined,
      })
      y += ROW_HEIGHT
    })
    y += GROUP_GAP
  }
  return { headings, rows, height: y }
}

const CORNER = 22
const NOTCH = 16

/**
 * How the current row meets the block beside it, `room` being the space
 * between the row and that end of the block. Far from it the block keeps its
 * round corner and the row flows into its side; right at it the two edges are
 * one straight line.
 */
export function joinCorner(room: number): { block: number; notch: number } {
  if (room < -ROW_HEIGHT) return { block: CORNER, notch: 0 }
  const free = Math.max(0, room)
  const notch = Math.min(NOTCH, (free * NOTCH) / (CORNER + NOTCH))
  return { block: Math.min(CORNER, free - notch), notch }
}

/** What was found beyond this device and is still below the fold. */
export function lateBelow(
  layout: SearchLayout,
  fold: number,
): { ids: Array<string>; count: number; next: PlacedRow | undefined } {
  const rows = layout.rows.filter(
    (row) => row.late && row.y + ROW_HEIGHT > fold,
  )
  const ids = layout.headings.flatMap(({ group, y }) =>
    group.source &&
    y + HEADING_HEIGHT + group.results.length * ROW_HEIGHT > fold
      ? [group.source]
      : [],
  )
  return { ids, count: rows.length, next: rows[0] }
}
