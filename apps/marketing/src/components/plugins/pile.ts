// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The box tipped out: every logo falls into the first screen and piles up. They
// can be thrown, a fast mouse pushes them aside, and scrolling rattles them.
// One that is only pressed opens the page of its plugin. The logos are ordinary
// images that this file moves; it draws nothing itself, and the loop stops as
// soon as the last one lies still.
import type Matter from 'matter-js'

const STEP_MS = 1000 / 60
/** Once they settle, this many hop and say their name. */
const INTRODUCTIONS = 3
/** As wide as the content of a page gets. On a wider screen they fall in the
 * middle and roll outwards, or 76 logos would be one thin row. */
const WIDEST_DROP = 1440
/** A press that moves less than this, and is over by then, is not a throw. */
const STILL = { px: 6, ms: 400 }
/** How far sideways a finger goes before it holds the logo under it. */
const SIDEWAYS = 8
/** As fast as a logo leaves the hand, or it would be thrown through a wall. */
const FASTEST = 34
/** A sweep across the pile: the speed in px/ms that gives all of its force, the
 * most force, and how far it reaches to the sides and up. All but the first are
 * in logos. On a phone the pile is packed tight, so a finger also has to move
 * what lies on top, or nothing under it could go anywhere. */
const BY_MOUSE = { full: 4, most: 0.16, wide: 1.25, high: 1.25 }
const BY_FINGER = { full: 1.6, most: 0.26, wide: 1.5, high: 6 }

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
  /** One was pressed, and not thrown. */
  pressed: (n: number) => void,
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
    ({ pointerType }) => {
      // A finger that lets go is not one that lost interest.
      if (!held && left === 0 && pointerType !== 'touch') say(-1)
    },
    { signal },
  )
  const hush = (n: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(() => named === n && say(-1), 1800)
  }
  box.addEventListener(
    'pointerdown',
    (event) => {
      const n = logoAt(event)
      if (n < 0 || held) return
      interrupt()
      say(n)
      if (event.pointerType === 'touch') {
        hop(n)
        hush(n)
        reach(n, event)
        return
      }
      event.preventDefault()
      grab(n, event)
    },
    { signal },
  )

  const isPress = (start: PointerEvent, end: PointerEvent) =>
    end.type === 'pointerup' &&
    end.timeStamp - start.timeStamp < STILL.ms &&
    Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) <
      STILL.px

  /** Follows one mouse or finger until it lets go, wherever it goes. */
  const track = (
    { pointerId }: PointerEvent,
    moved: (event: PointerEvent) => void,
    ended: (event: PointerEvent) => void,
  ) => {
    const over = new AbortController()
    const until = { signal: AbortSignal.any([signal, over.signal]) }
    const end = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      over.abort()
      ended(event)
    }
    window.addEventListener(
      'pointermove',
      (event) => event.pointerId === pointerId && moved(event),
      until,
    )
    window.addEventListener('pointerup', end, until)
    window.addEventListener('pointercancel', end, until)
    return () => over.abort()
  }

  // A finger that goes up or down scrolls the page (`touch-action` in the
  // styles), and the browser cancels it here. One that goes sideways has come
  // for the logo.
  const reach = (n: number, start: PointerEvent) => {
    const stop = track(
      start,
      (event) => {
        const across = Math.abs(event.clientX - start.clientX)
        const along = Math.abs(event.clientY - start.clientY)
        if (across < SIDEWAYS || across < along) return
        stop()
        if (held) return
        interrupt()
        say(n)
        grab(n, event)
      },
      (event) => {
        if (isPress(start, event)) pressed(n)
      },
    )
  }

  const grab = (n: number, start: PointerEvent) => {
    const body = bodies[n]
    bodies.forEach((it) => Sleeping.set(it, false))
    const hand = Constraint.create({
      pointA: pointAt(start),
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

    const byFinger = start.pointerType === 'touch'
    const inside = (value: number, room: number) =>
      Math.max(size / 2, Math.min(room - size / 2, value))
    track(
      start,
      (event) => {
        const { x, y } = pointAt(event)
        hand.pointA = { x: inside(x, width), y: inside(y, height) }
        if (byFinger) sweep(event)
      },
      (event) => {
        Composite.remove(engine.world, hand)
        held = null
        box.toggleAttribute('data-held', false)
        // A swipe is over before the logo is up to speed, so a finger gives it
        // its own.
        const { x, y } = byFinger ? pace(event) : body.velocity
        const speed = Math.hypot(x, y)
        const most = Math.min(1, FASTEST / (speed || 1))
        Body.setVelocity(body, { x: x * most, y: y * most })
        if (byFinger) hush(n)
        else if (isPress(start, event)) pressed(n)
      },
    )
  }

  // A fast pass pushes aside whatever is under it.
  let was: (Point & { time: number; vx: number; vy: number }) | null = null
  const sweep = (event: PointerEvent) => {
    const to = pointAt(event)
    const time = event.timeStamp
    const from = was
    const since = from ? time - from.time : Infinity
    if (since === 0) return
    was = { ...to, time, vx: 0, vy: 0 }
    if (!from || since > 80) return
    const vx = (was.vx = (to.x - from.x) / since)
    const vy = (was.vy = (to.y - from.y) / since)
    const speed = Math.hypot(vx, vy)
    if (speed < 0.9) return
    const { full, most, wide, high } =
      event.pointerType === 'touch' ? BY_FINGER : BY_MOUSE
    const force = Math.min(1, speed / full) * size * most
    let hit = false
    for (const body of bodies) {
      if (body === held?.bodyB) continue
      const dx = body.position.x - to.x
      const dy = body.position.y - to.y
      const away = Math.hypot(dx, dy)
      const near = Math.hypot(dx / wide, dy / (dy < 0 ? high : wide)) / size
      if (near >= 1) continue
      hit = true
      const close = 1 - near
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
  /** How fast the last sweep was when it ended, in what a body moves by. */
  const pace = ({ timeStamp }: PointerEvent): Point =>
    was && timeStamp - was.time < 80
      ? {
          x: was.vx * STEP_MS,
          // A little up, or it would only run into its neighbour.
          y: (was.vy - Math.abs(was.vx) * 0.4) * STEP_MS,
        }
      : { x: 0, y: 0 }
  const brush = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' && !held) sweep(event)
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
