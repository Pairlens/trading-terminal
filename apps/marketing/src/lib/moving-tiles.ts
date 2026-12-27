// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Tiles that change places the way panes do in the terminal. One is picked up
// with the mouse, or with a finger on its handle, and hangs from the pointer.
// The tile it is held over moves out of the way, and a solid gap shows where it
// will land. Two handles pressed one after the other do the same, and so do the
// arrow keys on a handle that was pressed. The styles are in
// src/styles/moving.css.
//
// The board is a grid that names its places `a`, `b`, `c` and so on. Without
// names, as on a phone where panes simply follow each other, nothing moves.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'

export type How = 'drag' | 'handles' | 'button'

const PLACES = 'abcdef'
/** `--ease-settle` and `--ease-drop`. A script cannot name a variable here. */
const SETTLE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const DROP = 'cubic-bezier(0.2, 1.3, 0.4, 1)'
/** Marks our own animations among those of the stylesheets. */
const TRAVEL = 'travel'
/** A press that moves less than this is still a press. */
const SLOP = 5
/** A tile in the hand is this wide at most, so the board stays in sight. */
const IN_HAND = { width: 320, scale: 0.8, tilt: -2.5 }
/** Close to an edge of the screen the page scrolls along. */
const EDGE = { size: 90, speed: 0.9 }
/** Outside the board by this much, a tile still lands on it. */
const NEAR = 40
/** What still belongs to the reader inside a tile. */
const NOT_A_HANDLE = 'a, button, input, textarea, select, pre'
const ARROWS: Record<string, number | undefined> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
}

/** Where a tile is, measured from the board, with its top left corner first. */
interface Box {
  x: number
  y: number
  width: number
  height: number
  scale: number
  tilt: number
}

const transform = ({ x, y, scale, tilt }: Omit<Box, 'width' | 'height'>) =>
  `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(${scale})`

const AT_REST = transform({ x: 0, y: 0, scale: 1, tilt: 0 })

function boxOf(tile: Element, board: DOMRect): Box {
  const { left, top, width, height } = tile.getBoundingClientRect()
  const [x, y] = [left - board.left, top - board.top]
  return { x, y, width, height, scale: 1, tilt: 0 }
}

/** The place a tile would land in when it is let go at this spot. Between two
 * places, and just outside the board, it is still the last one. Further away the
 * tile goes home. */
export function placeUnder(
  places: ReadonlyArray<Pick<Box, 'x' | 'y' | 'width' | 'height'>>,
  { x, y }: { x: number; y: number },
  { from, over }: { from: number; over: number },
): number {
  const within = (margin: number) =>
    places.findIndex(
      (box) =>
        box.width > 0 &&
        x >= box.x - margin &&
        x <= box.x + box.width + margin &&
        y >= box.y - margin &&
        y <= box.y + box.height + margin,
    )
  const place = within(0)
  if (place >= 0) return place
  return within(NEAR) >= 0 ? over : from
}

/** Moves a tile from where it was seen last to where it belongs now. */
function travel(tile: HTMLElement, from: Box, to: Box, dropped: boolean) {
  const away = { ...from, x: from.x - to.x, y: from.y - to.y }
  const zIndex = dropped ? 3 : 2
  tile.animate(
    [
      { transform: transform(away), transformOrigin: '0 0', zIndex },
      { transform: AT_REST, transformOrigin: '0 0', zIndex },
    ],
    { id: TRAVEL, duration: 550, easing: dropped ? DROP : SETTLE },
  )
  // The real size and not a scale, so the words never stretch.
  tile.animate(
    [from, to].map(({ width, height }) => ({
      width: `${width}px`,
      height: `${height}px`,
    })),
    { id: TRAVEL, duration: 450, easing: SETTLE },
  )
}

/** The tiles around a landing feel it. */
function nudge(tile: HTMLElement, box: Box, landing: Box) {
  const x = box.x + box.width / 2 - landing.x - landing.width / 2
  const y = box.y + box.height / 2 - landing.y - landing.height / 2
  const far = Math.hypot(x, y) || 1
  const aside = `translate(${(6 * x) / far}px, ${(6 * y) / far}px)`
  tile.animate(
    [
      { transform: 'none' },
      { transform: aside, offset: 0.35 },
      { transform: 'none' },
    ],
    { id: TRAVEL, duration: 380, delay: 110, easing: 'ease-out' },
  )
}

/** The click that ends a drag is not a press of whatever is under it. */
function swallowClick() {
  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', swallow, { capture: true, once: true })
  setTimeout(() => removeEventListener('click', swallow, { capture: true }))
}

export interface MovingTile {
  /** For the element that moves, a direct child of the board. */
  cell: {
    'data-tile': number
    'data-lifted'?: ''
    'data-held'?: ''
    style: CSSProperties
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  }
  /** For the button that picks it up. */
  grip: {
    'data-grip': ''
    'aria-pressed': boolean
    onClick: () => void
    onKeyDown: (event: ReactKeyboardEvent) => void
  }
  /** What the button says. */
  label: string
}

export function useMovingTiles({
  names,
  onLift,
  onMove,
}: {
  /** One for each tile, for the labels: "Pick up Python". */
  names: ReadonlyArray<string>
  onLift?: () => void
  onMove: (how: How) => void
}) {
  const board = useRef<HTMLDivElement>(null)
  /** Which tile is in each place. */
  const [order, setOrder] = useState(() => names.map((_, at) => at))
  /** The tile whose handle was pressed, waiting for a second one. */
  const [held, setHeld] = useState<number | null>(null)
  /** The place a tile was taken from, and the one it is held over. */
  const [drag, setDrag] = useState({ on: false, from: 0, over: 0 })
  const [status, setStatus] = useState('')

  const hand = useRef<{ tile: HTMLElement; box: Box } | null>(null)
  const landing = useRef<HTMLElement | null>(null)
  const before = useRef<Map<HTMLElement, Box> | null>(null)
  const letGo = useRef<(() => void) | null>(null)

  const tiles = () =>
    Array.from(
      board.current?.querySelectorAll<HTMLElement>(':scope > [data-tile]') ??
        [],
    )
  const tileAt = (place: number) =>
    tiles().find(({ dataset }) => Number(dataset.tile) === order[place])

  /** Call it right before tiles change places. */
  const remember = () => {
    const frame = board.current?.getBoundingClientRect()
    if (!frame || before.current) return
    before.current = new Map(
      tiles().map((tile) => [
        tile,
        tile === hand.current?.tile
          ? { ...hand.current.box }
          : boxOf(tile, frame),
      ]),
    )
  }

  // The tiles are in their new places already. Each one is put back where it
  // was seen last and travels from there.
  useLayoutEffect(() => {
    const was = before.current
    const frame = board.current?.getBoundingClientRect()
    if (!was || !frame) return
    before.current = null
    const landed = landing.current
    landing.current = null
    if (hand.current) was.delete(hand.current.tile)
    for (const tile of was.keys()) {
      for (const animation of tile.getAnimations()) {
        if (animation.id === TRAVEL) animation.cancel()
      }
      Object.assign(tile.style, { transform: '', width: '', height: '' })
    }
    if (reducedMotion()) return
    const now = new Map(
      [...was.keys()].map((tile) => [tile, boxOf(tile, frame)]),
    )
    const target = landed && now.get(landed)
    for (const [tile, from] of was) {
      const to = now.get(tile)
      if (!to || to.width === 0) continue
      const still =
        from.scale === 1 &&
        Math.hypot(from.x - to.x, from.y - to.y) < 1 &&
        Math.hypot(from.width - to.width, from.height - to.height) < 1
      if (!still) travel(tile, from, to, tile === landed)
      else if (target) nudge(tile, to, target)
    }
  })

  useEffect(() => () => letGo.current?.(), [])

  const exchange = (a: number, b: number, how: How) => {
    remember()
    setOrder((was) => {
      const next = [...was]
      next[a] = was[b]
      next[b] = was[a]
      return next
    })
    const words = `${names[order[a]]} and ${names[order[b]]} changed places`
    setStatus(words[0].toUpperCase() + words.slice(1))
    onMove(how)
  }

  const lift = (event: ReactPointerEvent<HTMLElement>, from: number) => {
    const tile = event.currentTarget
    const grid = board.current
    const pressed = event.target as Element
    if (!grid || letGo.current || event.button !== 0 || !event.isPrimary) return
    if (!pressed.closest('[data-grip]')) {
      // A finger on the rest of a tile scrolls the page.
      if (event.pointerType !== 'mouse') return
      if (pressed.closest(NOT_A_HANDLE)) return
    }
    if (getComputedStyle(grid).gridTemplateAreas === 'none') return

    const { pointerId } = event
    const start = { x: event.clientX, y: event.clientY }
    const pointer = { ...start }
    const calm = reducedMotion()
    const listening = new AbortController()
    let places: Array<Box> = []
    /** The spot of the tile that was grabbed, from its top left corner. */
    let grabbed = { x: 0, y: 0 }
    let over = from
    let request = 0
    let last = { time: 0, x: start.x }
    let speed = 0

    const step = (time: number) => {
      const holding = hand.current
      if (!holding) return
      const passed = Math.min(32, Math.max(1, time - last.time))
      const ease = calm ? 1 : 1 - Math.exp(-passed / 60)
      speed += ((pointer.x - last.x) / passed - speed) * ease
      last = { time, x: pointer.x }

      const above = Math.max(0, EDGE.size - pointer.y)
      const below = Math.max(0, pointer.y - (innerHeight - EDGE.size))
      const { top, bottom } = grid.getBoundingClientRect()
      const push = (bottom > innerHeight ? below : 0) - (top < 0 ? above : 0)
      if (push !== 0) {
        const share = Math.max(-1, Math.min(1, push / EDGE.size))
        scrollBy({ top: share * EDGE.speed * passed, behavior: 'instant' })
      }

      const frame = grid.getBoundingClientRect()
      const x = pointer.x - frame.left
      const y = pointer.y - frame.top
      const { box } = holding
      // Not `places[from]`: a row can change its height during a drag.
      const home = { x: tile.offsetLeft, y: tile.offsetTop }
      const small = Math.min(IN_HAND.scale, IN_HAND.width / box.width)
      const lean = Math.max(-9, Math.min(9, IN_HAND.tilt + speed * 7))
      box.scale += (small - box.scale) * ease
      box.tilt += ((calm ? 0 : lean) - box.tilt) * ease
      // The spot that was grabbed stays under the pointer.
      const [sin, cos] = [Math.sin, Math.cos].map((of) =>
        of((box.tilt * Math.PI) / 180),
      )
      box.x = x - box.scale * (grabbed.x * cos - grabbed.y * sin)
      box.y = y - box.scale * (grabbed.x * sin + grabbed.y * cos)
      tile.style.transform = transform({
        ...box,
        x: box.x - home.x,
        y: box.y - home.y,
      })

      const place = placeUnder(places, { x, y }, { from, over })
      if (place !== over) {
        over = place
        remember()
        setDrag({ on: true, from, over })
      }
      request = requestAnimationFrame(step)
    }

    const pickUp = () => {
      for (const other of tiles()) {
        for (const animation of other.getAnimations()) animation.finish()
      }
      const frame = grid.getBoundingClientRect()
      places = order.map((_, place) => {
        const other = tileAt(place)
        if (!other) throw new Error(`No tile in place ${place}`)
        return boxOf(other, frame)
      })
      const home = places[from]
      grabbed = {
        x: start.x - frame.left - home.x,
        y: start.y - frame.top - home.y,
      }
      hand.current = { tile, box: { ...home } }
      tile.style.width = `${home.width}px`
      tile.style.height = `${home.height}px`
      last.time = performance.now()
      setHeld(null)
      setDrag({ on: true, from, over })
      onLift?.()
      request = requestAnimationFrame(step)
    }

    const end = (dropped: boolean) => {
      listening.abort()
      cancelAnimationFrame(request)
      letGo.current = null
      if (!hand.current) return
      remember()
      landing.current = tile
      hand.current = null
      setDrag({ on: false, from, over })
      if (dropped && over !== from) exchange(from, over, 'drag')
      swallowClick()
    }

    const { signal } = listening
    letGo.current = () => end(false)
    window.addEventListener(
      'pointermove',
      (moved) => {
        if (moved.pointerId !== pointerId) return
        pointer.x = moved.clientX
        pointer.y = moved.clientY
        const far = Math.hypot(pointer.x - start.x, pointer.y - start.y)
        if (!hand.current && far > SLOP) pickUp()
      },
      { signal },
    )
    window.addEventListener('pointerup', () => end(true), { signal })
    window.addEventListener('pointercancel', () => end(false), { signal })
    window.addEventListener(
      'keydown',
      ({ key }) => {
        if (key === 'Escape') end(false)
      },
      { signal },
    )
  }

  const press = (tile: number, place: number) => {
    if (held === null) return setHeld(tile)
    setHeld(null)
    if (held !== tile) exchange(order.indexOf(held), place, 'handles')
  }

  const key = (event: ReactKeyboardEvent, tile: number, place: number) => {
    if (held !== tile) return
    if (event.key === 'Escape') return setHeld(null)
    const next = place + (ARROWS[event.key] ?? 0)
    if (next === place) return
    event.preventDefault()
    // A place can be hidden on a narrow screen.
    if (order[next] === undefined || !tileAt(next)?.offsetWidth) return
    exchange(place, next, 'handles')
  }

  const tile = (at: number): MovingTile => {
    const place = order.indexOf(at)
    const lifted = drag.on && drag.from === place
    // The tile under the one in the hand waits in the place that is free.
    const aside = drag.on && !lifted && drag.over === place
    const name = names[at]
    return {
      cell: {
        'data-tile': at,
        'data-lifted': lifted ? '' : undefined,
        'data-held': held === at ? '' : undefined,
        style: {
          '--place': PLACES[aside ? drag.from : place],
        } as CSSProperties,
        onPointerDown: (event) => lift(event, place),
      },
      grip: {
        'data-grip': '',
        'aria-pressed': held === at,
        onClick: () => press(at, place),
        onKeyDown: (event) => key(event, at, place),
      },
      label:
        held === null
          ? `Pick up ${name}`
          : held === at
            ? `Put ${name} back`
            : `Swap with ${name}`,
    }
  }

  return {
    /** Which tile is in each place. */
    order,
    tile,
    /** Swaps two places for somebody who only wants to watch. */
    swap: (a: number, b: number) => {
      setHeld(null)
      exchange(a, b, 'button')
    },
    board: {
      ref: board,
      'data-moving': drag.on ? ('' as const) : undefined,
      // Logos and pictures would start a drag of their own.
      onDragStart: (event: { preventDefault: () => void }) =>
        event.preventDefault(),
    },
    /** Where the tile in the hand will land. */
    gap: { '--place': PLACES[drag.over] } as CSSProperties,
    /** For a `role="status"`. */
    status,
  }
}
