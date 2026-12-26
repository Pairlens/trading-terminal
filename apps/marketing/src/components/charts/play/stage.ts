// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Where the demo on /charts is while the page scrolls. It grows out of its card
// until it is the whole window, stays there for a while, and folds back into a
// card. Only arithmetic here: `useStage` moves the real thing.

/** Everything in CSS pixels. */
export interface Room {
  /** The height of the window. */
  view: number
  /** What the page leaves free on both sides, and what the card keeps. */
  gutter: number
  /** How tall the card is before anything moves. */
  rest: number
  /** How long the card can be scrolled towards the top before it is there. */
  before: number
  /** How long the demo stays in the window after that. */
  run: number
}

export interface Box {
  /** 0 is a card, 1 is the whole window. */
  open: number
  /** From the top of the window. */
  top: number
  height: number
  /** On both sides. */
  side: number
}

/** The green under the card, the same as under the first screen of a page. */
export const UNDER = 32

const clamp = (value: number) => Math.min(1, Math.max(0, value))
/** Starts and ends softly, so the card never jumps off or bumps into place. */
const soft = (value: number) => value * value * (3 - 2 * value)
const between = (from: number, to: number, at: number) =>
  from + (to - from) * at

/** How far it is along both ways, for a top edge that is `past` pixels above
 * the top of the window. */
export function wayAt(past: number, { view, before, run }: Room) {
  const reach = Math.max(1, Math.min(view * 0.6, before))
  const fold = Math.max(1, Math.min(view * 0.5, run / 2))
  return {
    grown: clamp((past + reach) / reach),
    folded: clamp((past - (run - fold)) / fold),
    /** How much of its time as the whole window is over. */
    passed: clamp(past / Math.max(1, run - fold)),
  }
}

/** The card on its way out is as tall as the one that came in, or as tall as
 * fits. */
export const folded = ({ view, rest }: Room) =>
  Math.min(rest, view - UNDER - 16)

export function boxAt(
  { grown, folded: back }: { grown: number; folded: number },
  room: Room,
): Box {
  const up = soft(grown)
  const down = soft(back)
  const card = folded(room)
  return {
    open: up * (1 - down),
    top: between(0, room.view - UNDER - card, down),
    height: between(between(room.rest, room.view, up), card, down),
    side: between(room.gutter * (1 - up), room.gutter, down),
  }
}

/** One step of something that follows a hand: quick at first, then gentle, and
 * the same on a fast and a slow screen. */
export function follow(from: number, to: number, ms: number, lag = 70) {
  const next = to + (from - to) * Math.exp(-ms / lag)
  return Math.abs(next - to) < 0.0005 ? to : next
}
