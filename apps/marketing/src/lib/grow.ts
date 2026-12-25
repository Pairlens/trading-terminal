// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// A tile that opens into something big, and the big thing that goes back into
// its tile. Every part of it has a twin in the tile, the picture, the words and
// the button, and starts and lands exactly on that twin
// (packages/design-system/docs/motion.md).
import { reducedMotion } from '@pairlens/design-system/behaviors'

interface Rect {
  left: number
  top: number
  width: number
  height: number
}
/** The first line of some words: where it starts, and how big it is. */
interface Line {
  left: number
  top: number
  /** The height of the line, not of the letters. */
  height: number
  font: number
}

/** Where a part goes to lie on its twin, from its own top left corner. */
export interface Spot {
  x: number
  y: number
  scale: number
  /** How much of its left side the twin cuts off, in its own pixels. */
  cut?: number
}

/** The picture of a tile fills its frame from the top, and what does not fit is
 * cut off. `across` is its `object-position`: 0 keeps the left side of it, 1
 * the right side. This is the whole of it. */
export function pictureSpot(big: Rect, small: Rect, across = 0): Spot {
  const width = Math.max(small.width, (small.height * big.width) / big.height)
  const scale = width / big.width
  const off = (width - small.width) * across
  return {
    x: small.left - off - big.left,
    y: small.top - big.top,
    scale,
    cut: off / scale,
  }
}

/** The first letters lie on the first letters. */
export function wordsSpot(big: Line, small: Line): Spot {
  const scale = small.font / big.font
  return {
    x: small.left - big.left,
    y: small.top + small.height / 2 - (big.top + (scale * big.height) / 2),
    scale,
  }
}

function lineOf(element: HTMLElement): Line {
  const { left, top } = element.getBoundingClientRect()
  const style = getComputedStyle(element)
  return {
    left: left + parseFloat(style.paddingLeft),
    top: top + parseFloat(style.paddingTop),
    height: parseFloat(style.lineHeight),
    font: parseFloat(style.fontSize),
  }
}

export interface Twins {
  /** The big thing, and the tile. */
  stage: HTMLElement
  tile: HTMLElement
  /** What to look for in the stage, and in the tile. */
  pictures: ReadonlyArray<readonly [string, string]>
  words: ReadonlyArray<readonly [string, string]>
}

interface Move {
  part: HTMLElement
  /** As small as the tile, and as big as it gets. */
  small: Keyframe
  big: Keyframe
}

const MOVE = 'grow'
/** `--ease-settle`, and `--ease-pour` for the way back: it starts softer, so the
 * eye can follow where everything goes. */
const OPEN = { duration: 480, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
const CLOSE = { duration: 480, easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)' }

function movesOf({ stage, tile, pictures, words }: Twins): Array<Move> {
  const all = stage.getBoundingClientRect()
  const one = tile.getBoundingClientRect()
  const round = getComputedStyle(stage).borderTopLeftRadius
  const edges = [
    one.top - all.top,
    all.right - one.right,
    all.bottom - one.bottom,
    one.left - all.left,
  ].map((edge) => `${edge}px`)

  const moveOf = (part: HTMLElement, { x, y, scale, cut }: Spot): Move => ({
    part,
    small: {
      transform: `translate(${x}px, ${y}px) scale(${scale})`,
      ...(cut && { clipPath: `inset(0px 0px 0px ${cut}px)` }),
    },
    big: {
      transform: 'translate(0px, 0px) scale(1)',
      ...(cut && { clipPath: 'inset(0px 0px 0px 0px)' }),
    },
  })
  const pairs = (
    names: Twins['words'],
    spot: (big: HTMLElement, small: HTMLElement) => Spot,
  ) =>
    names.flatMap(([big, small]) => {
      const part = stage.querySelector<HTMLElement>(big)
      const twin = tile.querySelector<HTMLElement>(small)
      return part && twin ? [moveOf(part, spot(part, twin))] : []
    })

  return [
    {
      part: stage,
      small: { clipPath: `inset(${edges.join(' ')} round ${round})` },
      big: { clipPath: `inset(0px 0px 0px 0px round ${round})` },
    },
    ...pairs(pictures, (part, twin) =>
      pictureSpot(
        part.getBoundingClientRect(),
        twin.getBoundingClientRect(),
        parseFloat(getComputedStyle(twin).objectPosition) / 100,
      ),
    ),
    ...pairs(words, (part, twin) => wordsSpot(lineOf(part), lineOf(twin))),
  ]
}

const movesIn = (stage: HTMLElement) =>
  stage.getAnimations({ subtree: true }).filter(({ id }) => id === MOVE)

function start(
  { part }: Move,
  frames: Array<Keyframe>,
  timing: KeyframeAnimationOptions,
) {
  const origin = { transformOrigin: '0 0' }
  return part.animate(
    frames.map((frame) => ({ ...origin, ...frame })),
    { ...timing, id: MOVE, fill: 'forwards' },
  )
}

/** Opens the stage out of its tile. */
export function grow(twins: Twins) {
  if (reducedMotion()) return
  for (const move of movesOf(twins))
    // Nothing stays behind that would keep the close button from sticking.
    start(move, [move.small, move.big], OPEN).onfinish = ({ target }) =>
      (target as Animation).cancel()
}

/** Sends the stage back into its tile, from wherever it is on its way. */
export async function shrink(twins: Twins): Promise<void> {
  if (reducedMotion()) return
  const { stage } = twins
  const running = movesIn(stage)
  const now = new Map(
    running.map(({ effect }) => {
      const part = (effect as KeyframeEffect).target as HTMLElement
      const { transform, clipPath } = getComputedStyle(part)
      return [part, part === stage ? { clipPath } : { transform, clipPath }]
    }),
  )
  // Measured at full size.
  for (const animation of running) animation.cancel()
  const moves = movesOf(twins).map((move) =>
    start(move, [now.get(move.part) ?? move.big, move.small], CLOSE),
  )
  // The words of the tile break their lines in other places, so these leave on
  // the way and those are there at the end, when everything around them is
  // already the same.
  const fade = (part: Element, from: number, to: number) =>
    part.animate(
      [
        { opacity: 1 },
        { opacity: 1, offset: from },
        { opacity: 0, offset: to },
        { opacity: 0 },
      ],
      { duration: CLOSE.duration, id: MOVE, fill: 'forwards' },
    )
  for (const [big] of twins.words) {
    const part = stage.querySelector(big)
    if (part) moves.push(fade(part, 0.1, 0.5))
  }
  moves.push(fade(stage, 0.6, 0.95))
  await Promise.allSettled(moves.map(({ finished }) => finished))
}
