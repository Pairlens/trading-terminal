// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the coin preview stands on a board.
 *
 * Over the next column, exactly: the row it belongs to stays in sight, the
 * list it is in stays in sight, and what it covers is the list you are not
 * reading. No React and no DOM, so the arithmetic is tested as arithmetic.
 */

export type Rect = { x: number; y: number; w: number; h: number }

export type Side = 'left' | 'right'

/** What a card is read at when there is no column of its size to stand on. */
export const CARD_WIDTH = 335
/** A column this wide holds the card as it is. */
const NARROWEST = 264
const WIDEST = 420
/** Between two columns, and between a row and a card with nothing beside it. */
export const GAP = 10
/** Rounder than this and the row's edge would stand clear of the card's. */
export const CARD_RADIUS = 18
/** A row closer than this to an end of the card is lined up with it. */
const CLOSE = 28
/** Where on the card the first row meets it: over the middle, under the eye. */
const FIRST = 0.42

const right = (rect: Rect) => rect.x + rect.w
const bottom = (rect: Rect) => rect.y + rect.h
const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value))

export type Stand = {
  side: Side
  x: number
  w: number
  /** The column it covers, when it covers all of its width. */
  over: Rect | null
}

/**
 * Which side of its list, and how wide.
 *
 * To the right in the left half of the board and to the left in the other, so
 * that the card is never pushed against the edge of the window. Null on a
 * board of a single column: there is nothing beside the list to stand on.
 */
export function standBeside(
  home: Rect,
  columns: ReadonlyArray<Rect>,
): Stand | null {
  const after = columns
    .filter((column) => column.x >= right(home) - 1)
    .sort((a, b) => a.x - b.x)[0]
  const before = columns
    .filter((column) => right(column) <= home.x + 1)
    .sort((a, b) => right(b) - right(a))[0]
  const start = Math.min(...columns.map((column) => column.x))
  const end = Math.max(...columns.map(right))
  const early = home.x + home.w / 2 < (start + end) / 2 - 1
  const side: Side = (early ? after : !before) ? 'right' : 'left'
  const next = side === 'right' ? after : before
  if (!next) return null

  const fits = next.w >= NARROWEST && next.w <= WIDEST
  const room = side === 'right' ? end - next.x : right(next) - start
  const w = fits ? next.w : Math.min(CARD_WIDTH, room)
  return {
    side,
    x: side === 'right' ? next.x : right(next) - w,
    w,
    over: fits ? next : null,
  }
}

export type Height = {
  top: number
  /** Whether the card ends flush with the row, so that corner is square. */
  flushTop: boolean
  flushBottom: boolean
}

/**
 * How high up it stands.
 *
 * Going down a list the card stays where it is and only the coin on it
 * changes: a card that followed the pointer would have to be found again on
 * every row. It moves when the row would leave it, and lines its end up with a
 * row that is about to.
 */
export function standAt(
  row: Rect,
  cardHeight: number,
  bounds: { top: number; bottom: number },
  /** Where it stood for the row before this one. */
  before: number | null,
  /** A block has no row to hold on to, only its own top. */
  joined: boolean,
): Height {
  const last = Math.max(bounds.top, bounds.bottom - cardHeight)
  const within = (top: number) => clamp(top, bounds.top, last)
  if (!joined) {
    return { top: within(row.y), flushTop: false, flushBottom: false }
  }
  let top = before ?? row.y + row.h / 2 - cardHeight * FIRST
  top = Math.min(top, row.y - CLOSE)
  top = Math.max(top, bottom(row) - cardHeight + CLOSE)
  top = within(top)
  if (row.y - top < CLOSE) top = within(row.y)
  if (top + cardHeight - bottom(row) < CLOSE) {
    top = within(bottom(row) - cardHeight)
  }
  return {
    top,
    flushTop: row.y - top < CARD_RADIUS,
    flushBottom: top + cardHeight - bottom(row) < CARD_RADIUS,
  }
}

/** The part of a row that its scroller shows. Null when none of it is. */
export function visiblePart(row: Rect, scroller: Rect): Rect | null {
  const y = Math.max(row.y, scroller.y)
  const h = Math.min(bottom(row), bottom(scroller)) - y
  return h > 8 ? { ...row, y, h } : null
}
