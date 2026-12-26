// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The night sky of the GitHub link: see `star` in behaviors.ts, which says when.
 * The night opens out of the star next to the count, and one star after the
 * other joins up into a constellation that is a chart going up. It goes under
 * the word, through the star of the link and over the count, and its last star
 * moves like a live price. Everything here goes back the way it came.
 */

interface Point {
  x: number
  y: number
}
/** Where things are in the sky, in pixels from its top left corner. */
export interface Place {
  width: number
  height: number
  /** The star of the link. */
  star: Point
  /** What has to stay readable: the word, the star and the count. */
  words: { left: number; top: number; right: number; bottom: number }
  /** How big a star is. A block of the top bar has 1. */
  unit: number
  /** The menu of a phone, with a lot of sky over the link. */
  tall: boolean
}

/** The way under the word: how far to the star, and how far down from the word
 * to the bottom. */
const UNDER = [
  [0.07, 0.12],
  [0.22, 0.56],
  [0.42, 0.31],
  [0.62, 0.69],
  [0.82, 0.37],
] as const
/** The way over the count: how far from the star to the right edge, and how far
 * down from the top to the words. */
const OVER = [
  [0.26, 0.4],
  [0.55, 0.74],
  [0.86, 0.4],
] as const
/** The same with a menu full of sky: how far to the right edge, and how much of
 * the climb is done. */
const CLIMB = [
  [0.2, 0.32],
  [0.38, 0.2],
  [0.56, 0.62],
  [0.72, 0.5],
  [0.88, 1],
] as const

/** The stars of the constellation from left to right, and which one of them is
 * the star of the link. */
export function constellation({
  width,
  height,
  star,
  words,
  unit,
  tall,
}: Place): { points: Array<Point>; at: number } {
  const start = tall ? words.left / star.x : 0
  const right = width - star.x
  // Any steeper, and it is no longer a chart.
  const climb = Math.min(star.y - 14 * unit, right * 2)
  // Big stars need a little room under big letters.
  const floor = words.bottom + (tall ? 3 * unit : 0)
  const under = UNDER.map(([along, down]) => ({
    x: star.x * (start + (1 - start) * along),
    y: floor + (height - floor) * down,
  }))
  const over = tall
    ? CLIMB.map(([along, up]) => ({
        x: star.x + right * along,
        y: star.y - climb * up,
      }))
    : OVER.map(([along, down]) => ({
        x: star.x + right * along,
        y: words.top * down,
      }))
  return { points: [...under, star, ...over], at: under.length }
}

/** How far along the line each star is, from 0 to 1. The last one is met a
 * little early, so that there is time for it to light up. */
export function milestones(points: ReadonlyArray<Point>): Array<number> {
  let gone = 0
  const way = points.map(({ x, y }, n) => {
    const from = points[n - 1]
    return (gone += from ? Math.hypot(x - from.x, y - from.y) : 0)
  })
  return way.map((far) => (gone ? (far / gone) * 0.93 : 0))
}

/** In seconds: the night opens, the line is drawn. Going back is faster. */
const OPEN = 0.55
const DRAW = 0.92
const GOING_BACK = 1.8
/** The line starts when this much of the night is there. */
const DRAW_FROM = 0.45
/** From the first moment until the last star is lit, in milliseconds. */
export const SKY_MS = (OPEN * DRAW_FROM + DRAW) * 1000

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const settle = (k: number) => 1 - (1 - clamp(k)) ** 3
const pour = (value: number) => {
  const k = clamp(value)
  return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2
}
/** Goes too far, and comes back. */
const knob = (value: number) => {
  const k = clamp(value) - 1
  return 1 + 2.9 * k ** 3 + 1.9 * k ** 2
}

/** The same sky every time. */
function dice(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** A star like the one of the link. */
function drawStar(
  paint: CanvasRenderingContext2D,
  { x, y }: Point,
  size: number,
  colour: string,
) {
  if (size <= 0) return
  paint.beginPath()
  for (let corner = 0; corner < 10; corner++) {
    const angle = (corner / 5 - 0.5) * Math.PI
    const far = corner % 2 ? size / 2 : size
    paint.lineTo(x + far * Math.cos(angle), y + far * Math.sin(angle))
  }
  paint.fillStyle = colour
  paint.fill()
}
function drawDot(
  paint: CanvasRenderingContext2D,
  { x, y }: Point,
  size: number,
  colour: string,
) {
  if (size <= 0) return
  paint.beginPath()
  paint.arc(x, y, size, 0, Math.PI * 2)
  paint.fillStyle = colour
  paint.fill()
}

/** What the night has come to: it has begun, the words stand on it, and the line
 * is at the star of the link. */
export type Stage = 'coming' | 'night' | 'lit' | undefined

export interface Sky {
  /** `still` shows all of it at once. */
  open: (place: Place, still: boolean) => void
  close: (still: boolean) => void
  /** Where the pointer is on the link, from -1 to 1 both ways. */
  look: (x: number, y: number) => void
  /** Gone, without a way back. */
  clear: () => void
}

/** The sky on a canvas, which is the size `place` says. */
export function nightSky(
  canvas: HTMLCanvasElement,
  onStage: (stage: Stage) => void,
): Sky {
  const paint = canvas.getContext('2d')
  const colour = { night: '', line: '', gold: '', far: '' }
  const pointer = { x: 0, y: 0 }
  const goal = { x: 0, y: 0 }
  let place: Place | undefined
  let stars: Array<Point & { size: number; far: number }> = []
  let isOpen = false
  /** How much of the night is there, and how much of the line. */
  let night = 0
  let line = 0
  /** Seconds since it opened, and when the last picture was drawn. */
  let time = 0
  let then = 0
  let frame = 0
  let stage: Stage
  const tell = (next: Stage) => {
    if (next === stage) return
    stage = next
    onStage(stage)
  }

  const measure = (next: Place) => {
    place = next
    const { width, height, words, unit } = next
    const sharp = Math.min(3, devicePixelRatio || 1)
    canvas.width = Math.round(width * sharp)
    canvas.height = Math.round(height * sharp)
    paint?.setTransform(sharp, 0, 0, sharp, 0, 0)
    const style = getComputedStyle(canvas)
    colour.night = style.getPropertyValue('--night')
    colour.line = style.getPropertyValue('--cream')
    colour.gold = style.getPropertyValue('--field-gold')
    colour.far = style.getPropertyValue('--field-iris')
    const roll = dice(29)
    const many = Math.min(260, (width * height) / (unit > 1 ? 450 : 213) / unit)
    stars = Array.from({ length: Math.ceil(many) }, () => ({
      x: roll() * width,
      y: roll() * height,
      size: (0.5 + roll() * 0.6) * unit,
      far: roll(),
    })).filter(
      ({ x, y }) =>
        x < words.left - 4 ||
        x > words.right + 4 ||
        y < words.top - 2 ||
        y > words.bottom + 2,
    )
  }

  const draw = () => {
    if (!paint || !place) return
    const { width, height, star, words, unit, tall } = place
    paint.clearRect(0, 0, width, height)
    if (night <= 0) return tell(isOpen ? 'coming' : undefined)
    const reach = Math.hypot(
      Math.max(star.x, width - star.x),
      Math.max(star.y, height - star.y),
    )
    const edge = reach * pour(night) + 1
    const { points, at } = constellation(place)
    const met = milestones(points)
    const drawn = pour(line)
    // It is a live price.
    const last = points[points.length - 1]
    last.y +=
      (Math.sin(time * 2.3) * 0.6 + Math.sin(time * 5.1) * 0.4) *
      unit *
      (tall ? 4 : 2.2)

    if (line > 0 && drawn >= met[at]) tell('lit')
    else if (edge > Math.abs((words.left + words.right) / 2 - star.x))
      tell('night')
    else tell('coming')

    paint.save()
    paint.beginPath()
    paint.arc(star.x, star.y, edge, 0, Math.PI * 2)
    paint.clip()
    paint.fillStyle = colour.night
    paint.fillRect(0, 0, width, height)
    for (const { x, y, size, far } of stars) {
      const moved = {
        x: x - pointer.x * far * 3 * unit,
        y: y - pointer.y * far * 1.5 * unit,
      }
      drawDot(paint, moved, size * settle((night - far / 2) * 2), colour.far)
    }

    if (drawn > 0) {
      paint.beginPath()
      paint.moveTo(points[0].x, points[0].y)
      const long = points.map(({ x, y }, n) =>
        Math.hypot(x - (points[n - 1]?.x ?? x), y - (points[n - 1]?.y ?? y)),
      )
      let left = long.reduce((all, part) => all + part, 0) * drawn
      for (let n = 1; n < points.length && left > 0; n++) {
        const from = points[n - 1]
        const share = Math.min(1, left / long[n])
        paint.lineTo(
          from.x + (points[n].x - from.x) * share,
          from.y + (points[n].y - from.y) * share,
        )
        left -= long[n]
      }
      paint.strokeStyle = colour.line
      paint.lineWidth = 1.3 * unit
      paint.lineJoin = paint.lineCap = 'round'
      paint.stroke()
      // The line stops at the star of the link, and goes on behind it.
      drawDot(paint, star, 10.5 * unit * clamp(drawn * 20), colour.night)
    }
    points.forEach((point, n) => {
      if (n === at) return
      const isLast = point === last
      const hit = clamp((drawn - met[n]) * 9)
      const size =
        (1.7 + (isLast ? 2.4 : 1.9) * knob(hit)) *
        unit *
        settle((night - 0.3) * 2)
      drawStar(paint, point, size * 1.45, colour.night)
      const bright = isLast ? colour.gold : colour.line
      drawStar(paint, point, size, hit > 0 ? bright : colour.far)
    })
    paint.restore()
  }

  const tick = (now: number) => {
    // After a pause, for example of the whole tab, it goes on from there. The
    // first frame may be from before it was asked for.
    const passed = Math.min(0.05, Math.max(0, (now - then) / 1000))
    then = now
    time += passed
    const step = isOpen ? passed : -passed * GOING_BACK
    night = clamp(night + step / OPEN)
    if (!isOpen || night > DRAW_FROM) line = clamp(line + step / DRAW)
    const near = Math.min(1, passed * 9)
    pointer.x += (goal.x - pointer.x) * near
    pointer.y += (goal.y - pointer.y) * near
    draw()
    frame = isOpen || night > 0 ? requestAnimationFrame(tick) : 0
  }
  const go = (still: boolean) => {
    if (still) {
      cancelAnimationFrame(frame)
      frame = 0
      night = line = isOpen ? 1 : 0
      return draw()
    }
    if (frame) return
    then = performance.now()
    frame = requestAnimationFrame(tick)
  }

  return {
    open(next, still) {
      isOpen = true
      if (night === 0) {
        time = 0
        measure(next)
        // Before the first picture: a press may be over by then.
        tell('coming')
      }
      go(still)
    },
    close(still) {
      isOpen = false
      goal.x = goal.y = 0
      go(still)
    },
    look(x, y) {
      goal.x = x
      goal.y = y
    },
    clear() {
      isOpen = false
      go(true)
    },
  }
}
