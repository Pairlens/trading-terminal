// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the order button does under your hand.
 *
 * Touched, it empties to a deep shade of its own colour and the full colour
 * runs back in: with time while you hold it, or with your thumb on the phone.
 * The letters jump as the edge passes under them. Let go early and it springs
 * back with nothing sent. Full, it kicks, lights up and draws a check.
 *
 * Imperative on purpose. The fill moves every frame and rides on springs, and
 * the ticket around it is a form that must not re-render sixty times a second
 * while somebody commits money. React owns the words and the state; this owns
 * the pixels.
 *
 * The order leaves at `onFull`, before any of the finish plays. The finish
 * covers the wait for the venue, it never adds one, and it only says "sent"
 * once `settle('placed')` has been called.
 */
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

type Mode = 'rest' | 'hold' | 'drag' | 'back' | 'tip' | 'sent'

export type OrderButtonGesture = 'hold' | 'slide' | 'click'

export type OrderButtonMotionOptions = {
  gesture: OrderButtonGesture
  /** How long a hold runs before the order leaves. */
  holdMs: number
  disabled: boolean
  /** The gesture is complete, or a key asked: send the order now. */
  onFull: (byKey: boolean) => void
  /** The hand is on the button, or has left it. */
  onHold: (holding: boolean) => void
  /** Clicked where a hold is needed. The button is saying so itself. */
  onTip: (showing: boolean) => void
  /** The finish has played; whatever comes next can take the button's place. */
  onDone: (byKey: boolean) => void
}

export type OrderButtonMotion = {
  attach: (node: HTMLButtonElement | null) => void
  /** The venue's answer, or our own guard's. */
  settle: (outcome: 'placed' | 'refused') => void
  reset: () => void
  /** Whether a key may send: nobody's hand is on it and no order is out. */
  free: () => boolean
  /**
   * A key pressed anywhere sends. There is no hold to wait for: whoever has
   * these keys said once that a press is enough.
   */
  press: () => boolean
}

/** Shorter than this and it was a click, not a hold that changed its mind. */
const CLICK_MS = 260
/** How long "Press & hold" stays before the button's own name returns. */
const TIP_MS = 1750
/** Slack around the button: it shrinks a little under a finger. */
const STRAY_PX = 14
/** The slide's handle and the room it leaves, matching order-button.css. */
const HANDLE_PX = 72
const HANDLE_ROOM_PX = 78
/** Filled this far, the gesture is complete. */
const FULL = 0.985

export function createOrderButtonMotion(
  options: () => OrderButtonMotionOptions,
): OrderButtonMotion {
  let el: HTMLButtonElement | null = null
  let mode: Mode = 'rest'
  /** Fill, 0 to 1, and its speed. */
  let fill = 0
  let speed = 0
  let startedAt = 0
  let lastFrame = 0
  let sentAt = 0
  /** Whether a key sent the order that is out, and whether the venue took it. */
  let byKey = false
  let taken = false
  /** Drag: where it began, where it wants to be, how far it ever went. */
  let dragFrom = 0
  let dragGoal = 0
  let dragFar = 0
  /** The finger on the button. Any other one on the screen is not asked. */
  let finger = 0
  let frame = 0
  let centres: Array<number> = []
  const timers = new Set<ReturnType<typeof setTimeout>>()

  const part = (selector: string): HTMLElement | null =>
    el?.querySelector<HTMLElement>(selector) ?? null
  const rows = (): Array<Array<HTMLElement>> =>
    el
      ? [...el.querySelectorAll('[data-ob-row]')].map(
          (row) => [...row.children] as Array<HTMLElement>,
        )
      : []

  const later = (ms: number, run: () => void) => {
    const id = setTimeout(() => {
      timers.delete(id)
      run()
    }, ms)
    timers.add(id)
  }
  const clearTimers = () => {
    for (const id of timers) clearTimeout(id)
    timers.clear()
  }

  const measure = () => {
    centres = (rows()[0] ?? []).map((b) => b.offsetLeft + b.offsetWidth / 2)
  }

  const setTouched = (on: boolean) => {
    if (!el) return
    if (on) el.dataset.on = ''
    else delete el.dataset.on
  }

  const paint = () => {
    if (!el) return
    const slide = options().gesture === 'slide'
    const width = el.offsetWidth
    const calm = prefersReducedMotion()
    const edge = slide
      ? HANDLE_PX + (width - HANDLE_ROOM_PX) * fill
      : width * fill
    const rush = Math.min(1, Math.abs(speed) / 5)

    const ink = part('[data-ob-fill]')
    if (ink) {
      ink.style.clipPath =
        fill <= 0
          ? ''
          : slide
            ? `inset(0 ${width - edge + 33}px 0 0)`
            : `inset(0 ${width - edge}px 0 0 round 0 10px 10px 0)`
    }
    const handle = slide ? part('[data-ob-handle]') : null
    if (handle) {
      handle.style.transform = calm
        ? `translateX(${edge - HANDLE_PX}px)`
        : `translateX(${edge - HANDLE_PX}px) scale(${1 + 0.2 * rush}, ${1 - 0.14 * rush})`
    }

    // The letters under the edge jump and tilt over it. Quiet at both ends, so
    // the name settles before the button kicks.
    const alive =
      calm || fill <= 0
        ? 0
        : Math.min(1, fill * 9) * Math.min(1, (1 - fill) * 9 + 0.15)
    const lift = slide ? 13 : 8
    const reach = slide ? 30 : 24
    for (const row of rows()) {
      row.forEach((letter, i) => {
        const distance = ((centres[i] ?? 0) - edge) / reach
        const near = Math.exp(-distance * distance) * alive
        letter.style.transform =
          near > 0.01
            ? `translateY(${-lift * near}px) rotate(${distance * near * 16}deg) scale(${1 + 0.16 * near})`
            : ''
      })
    }

    el.style.transform =
      calm || mode === 'sent'
        ? ''
        : mode === 'hold'
          ? `translateY(3px) scale(${1 - 0.012 * fill}, ${1 - 0.05 * fill})`
          : ''
  }

  const run = () => {
    cancelAnimationFrame(frame)
    lastFrame = performance.now()
    frame = requestAnimationFrame(step)
  }

  const step = (now: number) => {
    if (!el) return
    // A frame's timestamp can be EARLIER than the `performance.now()` read at
    // the press. Clamped at zero, because `Math.pow` of a negative number is
    // NaN: no fill on screen, and an order that still goes out.
    const elapsed = Math.max(0, now - startedAt)
    const dt = Math.min(0.032, Math.max(0.001, (now - lastFrame) / 1000))
    const before = fill
    lastFrame = now

    if (mode === 'hold') {
      const share = Math.min(1, elapsed / Math.max(1, options().holdMs))
      fill = prefersReducedMotion()
        ? share
        : share >= 1
          ? 1
          : fill + (0.05 + 0.95 * Math.pow(share, 1.35) - fill) * 0.5
      speed = (fill - before) / dt
    } else if (mode === 'drag') {
      // A thumb resting on the slide without moving gets a small hop: this
      // thing slides.
      if (dragFar < 4 && elapsed > 380 && !prefersReducedMotion()) {
        const beat = elapsed - 380
        dragGoal =
          0.1 * Math.max(0, Math.sin(beat / 150)) * (beat % 1885 < 471 ? 1 : 0)
      }
      if (dragFar >= 4) setTouched(true)
      fill = dragGoal
      speed += ((fill - before) / dt - speed) * 0.35
    } else if (mode === 'back') {
      if (prefersReducedMotion()) {
        fill = 0
        speed = 0
        mode = 'rest'
      } else {
        speed += (-300 * fill - 23 * speed) * dt
        fill += speed * dt
        if (fill < 0) {
          fill = 0
          speed = speed < -1.2 ? -speed * 0.22 : 0
        }
        if (fill < 0.002 && Math.abs(speed) < 0.05) {
          fill = 0
          speed = 0
          mode = 'rest'
        }
      }
    } else if (mode === 'tip') {
      // Two nudges from the left: this is the way it wants to fill.
      const nudging =
        (elapsed > 170 && elapsed < 590) || (elapsed > 1010 && elapsed < 1430)
      fill =
        nudging && !prefersReducedMotion()
          ? 0.2 * Math.max(0, Math.sin(((elapsed - 170) / 420) * Math.PI))
          : 0
      if (elapsed > TIP_MS) endTip()
    }

    if ((mode === 'hold' || mode === 'drag') && fill >= FULL) {
      send()
      return
    }
    if (mode === 'rest') setTouched(false)
    paint()
    if (mode !== 'rest') frame = requestAnimationFrame(step)
  }

  const endTip = () => {
    fill = 0
    mode = 'rest'
    if (el) delete el.dataset.tip
    options().onTip(false)
  }

  const tip = () => {
    mode = 'tip'
    startedAt = performance.now()
    speed = 0
    setTouched(true)
    if (el) el.dataset.tip = ''
    release()
    options().onHold(false)
    options().onTip(true)
    run()
  }

  const send = (key = false) => {
    if (!el || mode === 'sent') return
    byKey = key
    taken = false
    fill = 1
    speed = 0
    mode = 'sent'
    sentAt = performance.now()
    cancelAnimationFrame(frame)
    paint()
    setTouched(false)
    release()
    options().onHold(false)
    options().onFull(byKey)
    vibrate([14, 50, 28])
    finish()
  }

  /** The kick, and the light spreading from the end where the fill arrived. */
  const finish = () => {
    if (!el) return
    const done = part('[data-ob-done]')
    if (!done) return
    delete done.dataset.state
    if (prefersReducedMotion()) {
      done.style.clipPath = 'none'
    } else {
      const width = el.offsetWidth
      const x = width - el.offsetHeight / 2
      el.animate(
        [
          { transform: 'translateY(3px) scale(.985,.95)' },
          { transform: 'translateY(-4px) scale(1.022,1.07)', offset: 0.4 },
          { transform: 'translateY(1px) scale(.997,.985)', offset: 0.72 },
          { transform: 'none' },
        ],
        { duration: 480, easing: 'ease-out' },
      )
      done.animate(
        [
          { clipPath: `circle(0px at ${x}px 50%)` },
          { clipPath: `circle(${width}px at ${x}px 50%)` },
        ],
        {
          duration: 400,
          easing: 'cubic-bezier(.3,.1,.2,1)',
          fill: 'both',
        },
      )
      const light = 'color-mix(in srgb, var(--ob-c) 48%, #fff)'
      done.animate(
        [
          { backgroundColor: light },
          { backgroundColor: light, offset: 0.3 },
          { backgroundColor: 'var(--ob-c)' },
        ],
        { duration: 640, easing: 'ease-out' },
      )
    }
    // A venue that takes its time gets a spinner, not a check it has not earned.
    later(420, () => {
      if (done.dataset.state === undefined) done.dataset.state = 'wait'
    })
  }

  const drawCheck = () => {
    const done = part('[data-ob-done]')
    if (!done) return
    done.dataset.state = 'sent'
    if (prefersReducedMotion()) return
    done
      .querySelector('path')
      ?.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: 230,
        delay: 20,
        easing: 'ease-out',
        fill: 'both',
      })
    done
      .querySelector('[data-ob-check]')
      ?.animate(
        [
          { transform: 'scale(.4) rotate(-18deg)' },
          { transform: 'scale(1.3) rotate(4deg)', offset: 0.6 },
          { transform: 'none' },
        ],
        { duration: 360, easing: 'ease-out', fill: 'both' },
      )
    done.querySelector('[data-ob-sent]')?.animate(
      [
        { transform: 'translateX(-14px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      {
        duration: 260,
        delay: 60,
        easing: 'cubic-bezier(.2,.8,.2,1)',
        fill: 'both',
      },
    )
  }

  const settle = (outcome: 'placed' | 'refused') => {
    if (mode !== 'sent' || !el) return
    const since = performance.now() - sentAt
    if (outcome === 'refused') {
      const button = el
      later(prefersReducedMotion() ? 0 : Math.max(0, 200 - since), () => {
        api.reset()
        if (prefersReducedMotion()) return
        button.animate(
          [
            { transform: 'none' },
            { transform: 'translateX(-7px)' },
            { transform: 'translateX(6px)' },
            { transform: 'translateX(-4px)' },
            { transform: 'none' },
          ],
          { duration: 320, easing: 'ease-out' },
        )
      })
      return
    }
    taken = true
    const checkIn = prefersReducedMotion() ? 0 : Math.max(0, 170 - since)
    later(checkIn, drawCheck)
    later(checkIn + (prefersReducedMotion() ? 500 : 650), () =>
      options().onDone(byKey),
    )
  }

  // ── The hand ──

  const release = () => {
    window.removeEventListener('pointermove', onDrag)
    window.removeEventListener('pointermove', onStray)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }

  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== finger) return
    // A quick slide arrives and lets go between two frames, before `step` has
    // seen it. It went all the way, so it counts.
    if (mode === 'drag' && event.type === 'pointerup' && dragGoal >= FULL) {
      send()
      return
    }
    letGo(event)
  }

  const letGo = (event?: Event) => {
    if (mode !== 'hold' && mode !== 'drag') return
    if (
      mode === 'hold' &&
      event &&
      event.type !== 'pointercancel' &&
      performance.now() - startedAt < CLICK_MS
    ) {
      tip()
      return
    }
    // A tap on the slide makes the handle hop, for the same reason.
    if (mode === 'drag' && dragFar < 4 && !prefersReducedMotion()) speed = 4.6
    mode = 'back'
    setTouched(false)
    release()
    options().onHold(false)
    run()
  }

  /** The board can be scaled, so pointer distances are divided back. */
  const scaleOf = (node: HTMLElement): number =>
    node.getBoundingClientRect().width / node.offsetWidth || 1

  const onDrag = (event: PointerEvent) => {
    if (!el || event.pointerId !== finger) return
    const moved = (event.clientX - dragFrom) / scaleOf(el)
    dragFar = Math.max(dragFar, Math.abs(moved))
    dragGoal = Math.max(
      0,
      Math.min(1, moved / (el.offsetWidth - HANDLE_ROOM_PX)),
    )
  }

  /** Sliding off the button takes the order back. */
  const onStray = (event: PointerEvent) => {
    if (!el || mode !== 'hold' || event.pointerId !== finger) return
    const box = el.getBoundingClientRect()
    if (
      event.clientX < box.left - STRAY_PX ||
      event.clientX > box.right + STRAY_PX ||
      event.clientY < box.top - STRAY_PX ||
      event.clientY > box.bottom + STRAY_PX
    ) {
      letGo()
    }
  }

  const hold = () => {
    if (mode === 'tip') endTip()
    measure()
    mode = 'hold'
    setTouched(true)
    startedAt = performance.now()
    options().onHold(true)
    run()
  }

  const onPointerDown = (event: PointerEvent) => {
    const { gesture, disabled } = options()
    if (event.button !== 0 || disabled || gesture === 'click') return
    if (mode === 'sent' || !el) return
    // Keeps the press from selecting text, and on a phone from scrolling.
    event.preventDefault()
    el.focus({ preventScroll: true })
    finger = event.pointerId
    if (gesture === 'slide') {
      measure()
      mode = 'drag'
      dragFar = 0
      dragGoal = fill
      dragFrom =
        event.clientX - fill * (el.offsetWidth - HANDLE_ROOM_PX) * scaleOf(el)
      startedAt = performance.now()
      options().onHold(true)
      window.addEventListener('pointermove', onDrag)
      run()
    } else {
      hold()
      window.addEventListener('pointermove', onStray)
    }
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    const { gesture, disabled } = options()
    // Click mode keeps the browser's own keyboard click.
    if (gesture === 'click') return
    event.preventDefault()
    if (disabled || event.repeat || mode === 'sent' || mode === 'hold') return
    hold()
  }

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    if (options().gesture === 'click') return
    event.preventDefault()
    letGo(event)
  }

  const onClick = (event: MouseEvent) => {
    const { gesture, disabled } = options()
    if (disabled || mode === 'sent') return
    // A click with no pointer and no key behind it is a screen reader pressing
    // the button. It has no way to hold, and asking for the press is already
    // deliberate.
    const fromAssistiveTech = event.detail === 0 && mode === 'rest'
    if (gesture === 'click' || fromAssistiveTech) {
      measure()
      send()
    }
  }

  const noMenu = (event: Event) => event.preventDefault()

  const attach = (node: HTMLButtonElement | null) => {
    if (node === el) return
    if (el) {
      cancelAnimationFrame(frame)
      clearTimers()
      release()
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('keydown', onKeyDown)
      el.removeEventListener('keyup', onKeyUp)
      el.removeEventListener('blur', letGo)
      el.removeEventListener('click', onClick)
      el.removeEventListener('contextmenu', noMenu)
    }
    el = node
    fill = 0
    speed = 0
    mode = 'rest'
    if (!node) return
    node.addEventListener('pointerdown', onPointerDown)
    node.addEventListener('keydown', onKeyDown)
    node.addEventListener('keyup', onKeyUp)
    node.addEventListener('blur', letGo)
    node.addEventListener('click', onClick)
    node.addEventListener('contextmenu', noMenu)
  }

  // The finish of a keyed order is only a picture of what is already done, so
  // the next key does not wait for it. After a press by hand the ticket clears
  // itself when the finish ends, and a key in between would send that amount
  // twice.
  const free = () =>
    el !== null &&
    mode !== 'hold' &&
    mode !== 'drag' &&
    (mode !== 'sent' || (byKey && taken))

  const api: OrderButtonMotion = {
    attach,
    settle,
    free,
    press: () => {
      if (!free()) return false
      if (mode === 'tip') endTip()
      api.reset()
      measure()
      send(true)
      return true
    },
    reset: () => {
      cancelAnimationFrame(frame)
      clearTimers()
      release()
      fill = 0
      speed = 0
      mode = 'rest'
      if (!el) return
      for (const animation of el.getAnimations({ subtree: true })) {
        animation.cancel()
      }
      setTouched(false)
      delete el.dataset.tip
      const done = part('[data-ob-done]')
      if (done) {
        done.style.clipPath = ''
        delete done.dataset.state
      }
      paint()
    },
  }
  return api
}

function vibrate(pattern: Array<number>): void {
  try {
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern)
  } catch {
    // No motor here.
  }
}
