// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Puts a card next to its row: reads the page, does the arithmetic of
 * `lib/hover-card/place.ts` and writes the styles.
 *
 * Outside React because it has to happen between the card being drawn and the
 * frame it is first seen in, and because what moves is one element that is
 * told where to go, not a tree that is drawn again.
 */
import type { ByWord, Rect, Side } from '@/lib/hover-card/place'
import {
  CARD_RADIUS,
  CARD_WIDTH,
  GAP,
  standAt,
  standBeside,
  standByWord,
  visiblePart,
} from '@/lib/hover-card/place'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

export type CardParts = {
  card: HTMLElement
  /** Dims the column the card stands on. */
  veil: HTMLElement
  /** From the row to the card, and the two inside corners where it lands. */
  bridge: HTMLElement
  above: HTMLElement
  below: HTMLElement
}

export type Stood = { row: HTMLElement; id: string; top: number }

/** What a row or a block says about itself, for whoever looks it up. */
export const rowOf = (list: HTMLElement, id: string): HTMLElement | null =>
  list.querySelector(`[data-peek="${CSS.escape(id)}"]`)

const EASE = 'cubic-bezier(0.2, 0.9, 0.2, 1)'
const WINDOW_EDGE = 8

const toRect = ({ left, top, width, height }: DOMRect): Rect => ({
  x: left,
  y: top,
  w: width,
  h: height,
})
const rectOf = (element: Element): Rect =>
  toRect(element.getBoundingClientRect())

function put(element: HTMLElement, { x, y, w, h }: Partial<Rect>): void {
  const { style } = element
  if (x !== undefined) style.left = `${x}px`
  if (y !== undefined) style.top = `${y}px`
  if (w !== undefined) style.width = `${w}px`
  if (h !== undefined) style.height = `${h}px`
}

/** Null when the row is not on screen any more. */
export function standCard(
  parts: CardParts,
  list: HTMLElement,
  id: string,
  before: Stood | null,
): Stood | null {
  const { card } = parts
  const element = rowOf(list, id)
  const row = element && visiblePart(rectOf(element), rectOf(list))
  if (!element || !row) return null
  const fresh = before?.id !== id

  if ('peekWord' in element.dataset) {
    const w = Math.min(CARD_WIDTH, window.innerWidth - 2 * WINDOW_EDGE)
    put(card, { w })
    const { x, y, at } = standByWord(
      [...element.getClientRects()].map(toRect),
      { w, h: card.offsetHeight },
      { w: window.innerWidth, h: window.innerHeight },
    )
    put(card, { x, y })
    standAlone(parts)
    if (before && before.row !== element) unmark(before.row)
    element.dataset.look = 'word'
    if (fresh) comeOut(card, at)
    return { row: element, id, top: y }
  }

  const columns = [...document.querySelectorAll('.board-card')]
  const rects = columns.map(rectOf)
  const middle = row.x + row.w / 2
  const home = rects.find(
    (rect) =>
      middle >= rect.x &&
      middle <= rect.x + rect.w &&
      row.y >= rect.y &&
      row.y <= rect.y + rect.h,
  )
  const beside = home ? standBeside(home, rects) : null
  const mark = (look: Side | 'alone') => {
    if (before && before.row !== element) unmark(before.row)
    element.dataset.look = look
  }

  if (!home || !beside) {
    // A board of one column. It goes under the row, or over it.
    const w = Math.min(CARD_WIDTH, row.w)
    put(card, { x: row.x + row.w - w, w })
    const h = card.offsetHeight
    const under = row.y + row.h + GAP
    const top =
      under + h <= window.innerHeight - WINDOW_EDGE
        ? under
        : Math.max(WINDOW_EDGE, row.y - GAP - h)
    put(card, { y: top })
    standAlone(parts)
    mark('alone')
    if (!before) rise(card)
    return { row: element, id, top }
  }

  const { side, x, w, over } = beside
  // A block has a colour of its own, so nothing grows out of it.
  const joined = !('peekBlock' in element.dataset)
  put(card, { x, w })
  const h = card.offsetHeight
  const bounds =
    h <= home.h
      ? { top: home.y, bottom: home.y + home.h }
      : { top: WINDOW_EDGE, bottom: window.innerHeight - WINDOW_EDGE }
  const { top, flushTop, flushBottom } = standAt(
    row,
    h,
    bounds,
    before?.top ?? null,
    joined,
  )
  put(card, { y: top })
  mark(joined ? side : 'alone')

  // Square where the row runs into it, round everywhere else.
  const corner = (flush: boolean, here: Side) =>
    joined && flush && here !== side ? '0' : `${CARD_RADIUS}px`
  card.style.borderRadius = [
    corner(flushTop, 'left'),
    corner(flushTop, 'right'),
    corner(flushBottom, 'right'),
    corner(flushBottom, 'left'),
  ].join(' ')

  parts.veil.hidden = !over
  if (over) {
    const look = getComputedStyle(columns[rects.indexOf(over)])
    put(parts.veil, over)
    parts.veil.style.background = look.backgroundColor
    parts.veil.style.borderRadius = look.borderRadius
  }

  const right = side === 'right'
  const from = right ? row.x + row.w - 1 : x + w - 1
  const to = right ? x + 1 : row.x + 1
  parts.bridge.hidden = !joined
  put(parts.bridge, { x: from, y: row.y, w: to - from, h: row.h })
  const inside = right ? x - GAP : x + w
  parts.above.hidden = !joined || flushTop
  parts.below.hidden = !joined || flushBottom
  put(parts.above, { x: inside, y: row.y - GAP })
  put(parts.below, { x: inside, y: row.y + row.h })
  for (const part of [parts.above, parts.below]) part.dataset.side = side

  if (!before) {
    if (joined) grow(parts, right, row, top, h)
    else rise(card)
  } else if (fresh && Math.abs(before.top - top) > 1) {
    move(card, before.top - top)
  }
  return { row: element, id, top }
}

/** Nothing it is joined to, and nothing it covers. */
function standAlone({ card, veil, bridge, above, below }: CardParts): void {
  card.style.borderRadius = `${CARD_RADIUS}px`
  for (const part of [veil, bridge, above, below]) part.hidden = true
}

export function unmark(row: HTMLElement): void {
  delete row.dataset.look
}

/** Out of the row and into the column, then up and down to its full height. */
function grow(
  { above, below, bridge, card }: CardParts,
  right: boolean,
  row: Rect,
  top: number,
  h: number,
): void {
  if (prefersReducedMotion()) return
  const over = Math.max(0, row.y - top)
  const under = Math.max(0, top + h - row.y - row.h)
  const shut = right ? `100% ${under}px 0` : `0 ${under}px 100%`
  card.animate(
    [
      { clipPath: `inset(${over}px ${shut})` },
      { clipPath: `inset(${over}px 0 ${under}px 0)`, offset: 0.32 },
      { clipPath: 'inset(0 0 0 0)' },
    ],
    { duration: 260, easing: EASE },
  )
  bridge.animate(
    [
      { clipPath: right ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' },
      { clipPath: 'inset(0 0 0 0)' },
    ],
    { duration: 60 },
  )
  for (const corner of [above, below]) {
    corner.animate(
      [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }],
      { duration: 260 },
    )
  }
}

function rise(card: HTMLElement): void {
  if (prefersReducedMotion()) return
  card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 })
}

/** Out of the word it belongs to, whichever side of it that is. */
function comeOut(card: HTMLElement, at: ByWord['at']): void {
  if (prefersReducedMotion()) return
  const from = {
    under: '0 -8px',
    over: '0 8px',
    right: '-8px 0',
    left: '8px 0',
  }
  card.animate(
    [
      { opacity: 0, translate: from[at] },
      { opacity: 1, translate: '0 0' },
    ],
    { duration: 160, easing: EASE },
  )
}

function move(card: HTMLElement, by: number): void {
  if (prefersReducedMotion()) return
  card.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], {
    duration: 180,
    easing: EASE,
  })
}
