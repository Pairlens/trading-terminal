// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The box tipped out: every logo falls into the first screen and piles up. They
// can be thrown, a fast pointer pushes them aside, and scrolling rattles them.
// The logos are ordinary images that this file moves; it draws nothing itself,
// and the loop stops as soon as the last one lies still.
import type Matter from 'matter-js'

const STEP_MS = 1000 / 60
/** Once they settle, this many hop and say their name. */
const INTRODUCTIONS = 3
/** As wide as the content of a page gets. On a wider screen they fall in the
 * middle and roll outwards, or 76 logos would be one thin row. */
const WIDEST_DROP = 1440

export interface Pile {
  shake: () => void
  stop: () => void
}

interface Point {
  x: number
  y: number
}

const jitter = (by: number) => (Math.random() - 0.5) * by

export function tipOut(
  {
    Bodies,
    Body,
    Composite,
    Constraint,
    Engine,
    Sleeping,
  }: Pick<
    typeof Matter,
    'Bodies' | 'Body' | 'Composite' | 'Constraint' | 'Engine' | 'Sleeping'
  >,
  box: HTMLElement,
  /** The bubble that says whose logo it is. */
  tag: HTMLElement,
  logos: ReadonlyArray<HTMLImageElement>,
): Pile {
  const width = box.clientWidth
  const height = box.clientHeight
  const size = Math.max(44, Math.min(76, width * 0.0475))
  const drop = Math.min(width, WIDEST_DROP)
  const lanes = Math.max(4, Math.floor(drop / (size * 1.9)))
  const ended = new AbortController()
  const { signal } = ended

  const engine = Engine.create({ enableSleeping: true })
  engine.gravity.y = 1.15

  const bodies = logos.map((logo, n) => {
    logo.style.width = logo.style.height = `${size}px`
    const body = Bodies.rectangle(
      (width - drop) / 2 + ((n % lanes) + 0.5 + jitter(0.4)) * (drop / lanes),
      -size - Math.floor(n / lanes) * size * 2.1 - Math.random() * size,
      size,
      size,
      {
        chamfer: { radius: size * 0.2 },
        restitution: 0.28,
        friction: 0.45,
        frictionAir: 0.008,
        angle: jitter(0.7),
        sleepThreshold: 45,
      },
    )
    Body.setInertia(body, body.inertia * 3)
    return body
  })
  const wall = (x: number, y: number, w: number, h: number) =>
    Bodies.rectangle(x, y, w, h, { isStatic: true, friction: 0.6 })
  Composite.add(engine.world, [
    wall(width / 2, height + 300, width + 1200, 600),
    wall(-300, height / 2 - 3000, 600, height + 8000),
    wall(width + 300, height / 2 - 3000, 600, height + 8000),
    ...bodies,
  ])

  // ── The name over a logo ──
  let named = -1
  const placeTag = () => {
    if (named < 0) return
    const { x, y } = bodies[named].position
    const left = Math.max(8, Math.min(width - tag.offsetWidth - 8, x - 18))
    const top = y - size * 0.62 - tag.offsetHeight - 4
    tag.style.transform = `translate(${left}px, ${top}px)`
  }
  const say = (n: number) => {
    named = n
    tag.toggleAttribute('data-on', n >= 0)
    if (n < 0) return
    tag.textContent = logos[n].dataset.name ?? ''
    placeTag()
  }

  // ── The loop ──
  let held: Matter.Constraint | null = null
  let frame = 0
  let last = 0
  let owed = 0
  const step = (now: number) => {
    owed = Math.min(50, owed + (last ? now - last : STEP_MS))
    last = now
    while (owed >= STEP_MS) {
      Engine.update(engine, STEP_MS)
      owed -= STEP_MS
    }
    let moving = held !== null
    bodies.forEach((body, n) => {
      const { x, y } = body.position
      // Thrown through a wall: back in from the top.
      if (y > height + 400 || x < -400 || x > width + 400) {
        Body.setPosition(body, { x: width / 2, y: -size })
        Body.setVelocity(body, { x: 0, y: 0 })
      }
      if (!body.isSleeping) moving = true
      logos[n].style.transform =
        `translate(${body.position.x - size / 2}px, ${body.position.y - size / 2}px) rotate(${body.angle}rad)`
    })
    placeTag()
    frame = moving ? requestAnimationFrame(step) : 0
  }
  const run = () => {
    if (frame || signal.aborted) return
    last = 0
    frame = requestAnimationFrame(step)
  }

  const push = (body: Matter.Body, velocity: Point, spin: number) => {
    Sleeping.set(body, false)
    Body.setVelocity(body, velocity)
    Body.setAngularVelocity(body, spin)
  }
  const hop = (n: number) => {
    push(bodies[n], { x: jitter(3), y: -size * 0.092 }, jitter(0.09))
    run()
  }

  // ── Introductions ──
  let left = INTRODUCTIONS
  let timer = 0
  const introduce = () => {
    if (held || left === 0) return
    left -= 1
    const onTop = bodies
      .map(({ position }, n) => ({ ...position, n }))
      .sort((a, b) => a.y - b.y)
      .slice(0, 14)
      .filter(({ x }) => x > width * 0.08 && x < width * 0.86)
    if (onTop.length === 0) return
    const { n } = onTop[Math.floor(Math.random() * onTop.length)]
    hop(n)
    say(n)
    timer = window.setTimeout(() => {
      if (left > 0) introduce()
      else if (named === n) say(-1)
    }, 2100)
  }
  const interrupt = () => {
    clearTimeout(timer)
    left = 0
  }

  // ── The pointer ──
  const pointAt = (event: PointerEvent): Point => {
    const rect = box.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const logoAt = (event: PointerEvent) =>
    logos.indexOf(event.target as HTMLImageElement)

  box.addEventListener(
    'pointerover',
    (event) => {
      const n = logoAt(event)
      if (n < 0 || held) return
      interrupt()
      say(n)
    },
    { signal },
  )
  box.addEventListener(
    'pointerout',
    () => {
      if (!held && left === 0) say(-1)
    },
    { signal },
  )
  box.addEventListener(
    'pointerdown',
    (event) => {
      const n = logoAt(event)
      if (n < 0) return
      interrupt()
      say(n)
      // A finger scrolls the page, so a touched logo only hops.
      if (event.pointerType === 'touch') {
        hop(n)
        timer = window.setTimeout(() => named === n && say(-1), 1800)
        return
      }
      event.preventDefault()
      grab(n, pointAt(event))
    },
    { signal },
  )

  const grab = (n: number, at: Point) => {
    const body = bodies[n]
    bodies.forEach((it) => Sleeping.set(it, false))
    const hand = Constraint.create({
      pointA: at,
      bodyB: body,
      pointB: { x: 0, y: 0 },
      length: 0,
      stiffness: 0.12,
      damping: 0.1,
    })
    Composite.add(engine.world, hand)
    held = hand
    box.toggleAttribute('data-held', true)
    run()

    const inside = (value: number, room: number) =>
      Math.max(size / 2, Math.min(room - size / 2, value))
    const gone = new AbortController()
    const until = { signal: AbortSignal.any([signal, gone.signal]) }
    const drop = () => {
      gone.abort()
      Composite.remove(engine.world, hand)
      held = null
      box.toggleAttribute('data-held', false)
      const speed = Math.hypot(body.velocity.x, body.velocity.y)
      if (speed > 34) {
        const { x, y } = body.velocity
        Body.setVelocity(body, { x: (x * 34) / speed, y: (y * 34) / speed })
      }
    }
    window.addEventListener(
      'pointermove',
      (event) => {
        const { x, y } = pointAt(event)
        hand.pointA = { x: inside(x, width), y: inside(y, height) }
      },
      until,
    )
    window.addEventListener('pointerup', drop, until)
    window.addEventListener('pointercancel', drop, until)
  }

  // A fast pass pushes aside whatever is under it.
  let was: (Point & { time: number }) | null = null
  const brush = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || held) return
    const to = pointAt(event)
    const time = event.timeStamp
    const from = was
    was = { ...to, time }
    if (!from || time === from.time || time - from.time > 80) return
    const vx = (to.x - from.x) / (time - from.time)
    const vy = (to.y - from.y) / (time - from.time)
    const speed = Math.hypot(vx, vy)
    if (speed < 0.9) return
    const force = Math.min(1, speed / 4) * size * 0.16
    const reach = size * 1.25
    let hit = false
    for (const body of bodies) {
      const dx = body.position.x - to.x
      const dy = body.position.y - to.y
      const away = Math.hypot(dx, dy)
      if (away >= reach) continue
      hit = true
      const close = 1 - away / reach
      const lift = force * (0.4 + close)
      const side = (vx / speed) * 0.8 + (dx / (away || 1)) * 0.5
      const up = (vy / speed) * 0.5 + (dy / (away || 1)) * 0.4 - 0.55
      push(
        body,
        {
          x: body.velocity.x * 0.5 + side * lift,
          y: body.velocity.y * 0.5 + up * lift,
        },
        (vx / speed) * 0.06 * close,
      )
    }
    if (hit) run()
  }
  box.parentElement?.addEventListener('pointermove', brush, {
    passive: true,
    signal,
  })

  // Scrolling moves the box, so what is in it jumps a little.
  let scrolled: { top: number; time: number } | null = null
  const rattle = () => {
    if (held) return
    const time = performance.now()
    const before = scrolled
    if (before && time - before.time < 90) return
    const { top } = box.getBoundingClientRect()
    scrolled = { top, time }
    if (!before || time - before.time > 300 || top + height < 0) return
    const force = Math.min(1, Math.abs(top - before.top) / 260)
    if (force < 0.12) return
    for (const body of bodies) {
      Sleeping.set(body, false)
      Body.setVelocity(body, {
        x: body.velocity.x + jitter(size * 0.07 * force),
        y: body.velocity.y - Math.random() * size * 0.085 * force,
      })
    }
    run()
  }
  window.addEventListener('scroll', rattle, { passive: true, signal })

  run()
  timer = window.setTimeout(introduce, 4300)

  return {
    shake: () => {
      interrupt()
      say(-1)
      for (const body of bodies) {
        push(
          body,
          { x: jitter(size * 0.3), y: -size * (0.09 + Math.random() * 0.13) },
          jitter(0.3),
        )
      }
      run()
    },
    stop: () => {
      ended.abort()
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      say(-1)
      Composite.clear(engine.world, false)
      Engine.clear(engine)
    },
  }
}
