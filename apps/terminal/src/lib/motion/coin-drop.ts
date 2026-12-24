// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an account holds, falling in as coins.
 *
 * Discs with weight: they pile up, roll off the words of the title and can be
 * picked up and thrown. A total counts up as each one lands, never before.
 * Positions are moved first and speeds read back from them, which is what
 * keeps a pile still instead of trembling.
 */
import { prefersReducedMotion } from './reduced-motion'

export type Coin = { element: HTMLElement; radius: number; value: number }

type Body = Coin & {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  spin: number
  wasX: number
  wasY: number
  startsAt: number
  falling: boolean
  landed: boolean
  held: { x: number; y: number } | null
}
type Wall = { left: number; right: number; top: number; bottom: number }
/** `first` is null for a wall or the floor. The normal points at `second`. */
type Contact = {
  first: Body | null
  second: Body
  nx: number
  ny: number
  before: number
}

const SUBSTEPS = 8
const STEP = 1 / 60 / SUBSTEPS
const GRAVITY = 2900
const THROW = 2600
const REST = 14

const clamp = (value: number, limit: number) =>
  Math.max(-limit, Math.min(limit, value))

/** How much one coin stands for: a round amount that makes 8 to 20 coins. */
export function coinWorth(total: number): number {
  for (let unit = 0.01; ; unit *= 10) {
    for (const step of [1, 2, 5]) {
      if (total / (step * unit) <= 20) return step * unit
    }
  }
}

export function dropCoins(
  box: HTMLElement,
  {
    coins,
    walls: solid,
    from,
    total,
    delay = 200,
    onTotal,
  }: {
    coins: ReadonlyArray<Coin>
    /** What the coins roll off, besides the edges of the box. */
    walls: ReadonlyArray<Element>
    /** The stretch at the top of the box where they come in. */
    from: readonly [number, number]
    total: number
    delay?: number
    onTotal: (value: number) => void
  },
): () => void {
  const width = box.offsetWidth
  const height = box.offsetHeight
  const bounds = box.getBoundingClientRect()
  const walls = solid.map((element): Wall => {
    const r = element.getBoundingClientRect()
    return {
      left: r.left - bounds.left,
      right: r.right - bounds.left,
      top: r.top - bounds.top,
      bottom: r.bottom - bounds.top,
    }
  })

  const bodies = coins.map((coin, i): Body => {
    const x = from[0] + (from[1] - from[0]) * Math.random()
    return {
      ...coin,
      x,
      y: -coin.radius - 10,
      vx: (Math.random() - 0.5) * 240,
      vy: 800,
      angle: Math.random() * 40 - 20,
      spin: 0,
      wasX: x,
      wasY: 0,
      startsAt: delay + i * 42,
      falling: false,
      landed: false,
      held: null,
    }
  })

  let clock = 0
  let sum = 0
  let shown = 0
  let landed = 0
  let quiet = 0
  let frame = 0
  let last = 0

  const land = (body: Body) => {
    if (body.landed) return
    body.landed = true
    landed += 1
    // The parts were rounded; the last one brings the exact total.
    sum = landed === bodies.length ? total : sum + body.value
  }

  const step = () => {
    clock += STEP * 1000
    for (const b of bodies) {
      if (!b.falling) {
        if (clock < b.startsAt) continue
        b.falling = true
        b.element.style.visibility = 'visible'
      }
      if (b.held) {
        b.vx = clamp((b.held.x - b.x) * 22, THROW)
        b.vy = clamp((b.held.y - b.y) * 22, THROW)
      } else {
        b.vy += GRAVITY * STEP
      }
      b.wasX = b.x
      b.wasY = b.y
      b.x += b.vx * STEP
      b.y += b.vy * STEP
      b.angle += b.spin * STEP * 57.3
    }

    const contacts: Array<Contact> = []
    const touch = (b: Body, nx: number, ny: number) =>
      contacts.push({
        first: null,
        second: b,
        nx,
        ny,
        before: b.vx * nx + b.vy * ny,
      })
    bodies.forEach((a, i) => {
      if (!a.falling) return
      for (const b of bodies.slice(i + 1)) {
        if (!b.falling) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const apart = Math.hypot(dx, dy) || 0.01
        const into = a.radius + b.radius - apart
        if (into <= 0) continue
        const nx = dx / apart
        const ny = dy / apart
        contacts.push({
          first: a,
          second: b,
          nx,
          ny,
          before: (b.vx - a.vx) * nx + (b.vy - a.vy) * ny,
        })
        const share = a.held ? 0 : b.held ? 1 : 0.5
        a.x -= nx * into * share
        a.y -= ny * into * share
        b.x += nx * into * (1 - share)
        b.y += ny * into * (1 - share)
        if (a.landed || b.landed) {
          land(a)
          land(b)
        }
      }
      for (const wall of walls) {
        const cx = Math.max(wall.left, Math.min(a.x, wall.right))
        const cy = Math.max(wall.top, Math.min(a.y, wall.bottom))
        const dx = a.x - cx
        const dy = a.y - cy
        const apart = Math.hypot(dx, dy)
        if (apart >= a.radius) continue
        // Its middle is inside the wall: it leaves by the top.
        const nx = apart < 0.001 ? 0 : dx / apart
        const ny = apart < 0.001 ? -1 : dy / apart
        touch(a, nx, ny)
        a.x = cx + nx * a.radius
        a.y = (apart < 0.001 ? wall.top : cy) + ny * a.radius
        if (ny < -0.3) land(a)
      }
      if (a.y > height - a.radius) {
        touch(a, 0, -1)
        a.y = height - a.radius
        land(a)
      }
      if (a.x < a.radius) {
        touch(a, 1, 0)
        a.x = a.radius
      } else if (a.x > width - a.radius) {
        touch(a, -1, 0)
        a.x = width - a.radius
      }
    })

    for (const b of bodies) {
      if (!b.falling) continue
      b.vx = (b.x - b.wasX) / STEP
      b.vy = (b.y - b.wasY) / STEP
      if (b.held) {
        b.vx = clamp(b.vx, 1900)
        b.vy = clamp(b.vy, 1900)
      }
    }

    for (const { first: a, second: b, nx, ny, before } of contacts) {
      const ax = a?.vx ?? 0
      const ay = a?.vy ?? 0
      const away = (b.vx - ax) * nx + (b.vy - ay) * ny
      const along = (b.vx - ax) * -ny + (b.vy - ay) * nx
      const bounce = before < -120 ? -before * (a ? 0.22 : 0.34) : 0
      let push = bounce - away
      if (push < 0 && away > 0 && !bounce) push = Math.max(push, -away)
      const grip = -along * (a ? 0.06 : 0.035)
      const ix = push * nx + grip * -ny
      const iy = push * ny + grip * nx
      if (a) {
        a.vx -= ix / 2
        a.vy -= iy / 2
        b.vx += ix / 2
        b.vy += iy / 2
        a.spin += (-along / a.radius - a.spin) * 0.05
        b.spin += (-along / b.radius - b.spin) * 0.05
      } else {
        b.vx += ix
        b.vy += iy
        b.spin += (along / b.radius - b.spin) * 0.2
      }
    }
  }

  const draw = () => {
    for (const b of bodies) {
      if (!b.falling) continue
      b.element.style.transform = `translate(${b.x - b.radius}px, ${b.y - b.radius}px) rotate(${b.angle}deg)`
    }
  }

  const tick = (now: number) => {
    const passed = Math.min(34, Math.max(0, now - last))
    last = now
    const steps = Math.max(1, Math.round(passed / 1000 / STEP))
    for (let i = 0; i < steps; i++) step()
    draw()
    shown += (sum - shown) * 0.3
    if (Math.abs(sum - shown) < total / 1000) shown = sum
    onTotal(shown)
    const busy =
      shown !== sum ||
      bodies.some((b) => !b.falling || b.held || Math.hypot(b.vx, b.vy) > REST)
    quiet = busy ? 0 : quiet + 1
    frame = quiet < 24 ? requestAnimationFrame(tick) : 0
  }
  const wake = () => {
    quiet = 0
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  const stop = new AbortController()
  const { signal } = stop
  const inside = (event: PointerEvent) => {
    const r = box.getBoundingClientRect()
    return { x: event.clientX - r.left, y: event.clientY - r.top }
  }
  for (const b of bodies) {
    b.element.addEventListener(
      'pointerdown',
      (event) => {
        event.preventDefault()
        b.element.setPointerCapture(event.pointerId)
        b.held = inside(event)
        wake()
      },
      { signal },
    )
    b.element.addEventListener(
      'pointermove',
      (event) => {
        if (b.held) b.held = inside(event)
      },
      { signal },
    )
    for (const end of ['pointerup', 'pointercancel'] as const) {
      b.element.addEventListener(end, () => (b.held = null), { signal })
    }
  }

  if (prefersReducedMotion()) {
    // Straight to where they would have come to rest.
    for (let i = 0; i < 60 * SUBSTEPS * 6; i++) step()
    draw()
    onTotal(total)
  } else {
    onTotal(0)
    wake()
  }
  return () => {
    stop.abort()
    cancelAnimationFrame(frame)
  }
}
