// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The movement, without a framework. Each behaviour takes an element, starts,
 * and returns a function that stops it. React components hand them to `ref`,
 * which calls that function on unmount. A static page calls `startBehaviors()`
 * once per page load:
 *
 *   <script>
 *     import { startBehaviors } from '@pairlens/design-system/behaviors'
 *     document.addEventListener('astro:page-load', () => startBehaviors())
 *   </script>
 *
 * Everything on a page is usable without any of this. Under
 * `prefers-reduced-motion` nothing moves by itself.
 */

export type Stop = () => void
type Behavior = (element: HTMLElement) => Stop

const NOTHING: Stop = () => {}

/** Asked every time something is about to move, because it can change while a
 * page is open. */
export function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** How much of an element can be seen, from 0 to 1. Something taller than the
 * screen counts as 1 when it fills the screen: on a phone most things are, and
 * a share of their own height would be reached far too early or never. */
export function seenShare(seen: number, height: number, screen: number) {
  const most = Math.min(height, screen)
  return most > 0 ? Math.min(1, seen / most) : 0
}

/** In a hundred steps, so a tall element reports often enough. */
const STEPS = Array.from({ length: 101 }, (_, step) => step / 100)

/**
 * Calls back with true once somebody can really see an element, which is when
 * `share` of it is on screen (`seenShare`), and with false when most of that
 * has left again. In between nothing changes, so a small scroll never stops
 * what is moving.
 */
export function onScreen(
  element: Element,
  callback: (visible: boolean) => void,
  share = 0.6,
): Stop {
  let visible: boolean | undefined
  const observer = new IntersectionObserver(
    (entries) => {
      const { boundingClientRect, intersectionRect, rootBounds } =
        entries[entries.length - 1]
      const seen = seenShare(
        intersectionRect.height,
        boundingClientRect.height,
        rootBounds?.height ?? innerHeight,
      )
      const next = seen >= (visible ? share / 3 : share)
      if (next === visible) return
      visible = next
      callback(next)
    },
    { threshold: STEPS },
  )
  observer.observe(element)
  return () => observer.disconnect()
}

/** Restarts a CSS animation that hangs off an attribute. */
function replay(element: HTMLElement, attribute: string) {
  element.removeAttribute(attribute)
  void element.offsetWidth
  element.setAttribute(attribute, '')
}

/** How long a column stays open before the next one turns. */
const TURN_MS = 3800

/**
 * The seven columns. A press opens one. With `data-auto` they also turn on
 * their own while on screen, until the reader takes over by pressing one, or
 * presses the pause button (`data-pds-pause` anywhere in the same section).
 */
export const columns: Behavior = (element) => {
  const all = Array.from(element.querySelectorAll<HTMLElement>('.pds-column'))
  if (all.length === 0) return NOTHING
  const pause = (
    element.closest('section') ?? element.parentElement
  )?.querySelector<HTMLElement>('[data-pds-pause]')
  const stops: Array<Stop> = []
  let paused = !element.hasAttribute('data-auto')
  let visible = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const open = (target: HTMLElement) => {
    for (const column of all) {
      const on = column === target
      column.toggleAttribute('data-open', on)
      column
        .querySelector('.pds-column-button')
        ?.setAttribute('aria-expanded', String(on))
    }
  }
  const schedule = () => {
    clearTimeout(timer)
    const turning = !paused && visible && !reducedMotion()
    element.toggleAttribute('data-turning', turning)
    if (!turning) return
    timer = setTimeout(() => {
      const current = all.findIndex((c) => c.hasAttribute('data-open'))
      open(all[(current + 1) % all.length])
      schedule()
    }, TURN_MS)
  }
  const setPaused = (next: boolean) => {
    paused = next
    pause?.setAttribute('aria-pressed', String(next))
    schedule()
  }

  element.style.setProperty('--turn', `${TURN_MS}ms`)
  const press = (event: Event) => {
    const column = (event.target as Element).closest<HTMLElement>('.pds-column')
    if (!column || !all.includes(column)) return
    // Logos and links inside an open column stay pressable.
    if ((event.target as Element).closest('.pds-column-body')) return
    open(column)
    setPaused(true)
  }
  element.addEventListener('click', press)
  stops.push(() => element.removeEventListener('click', press))
  if (pause) {
    const toggle = () => setPaused(!paused)
    pause.setAttribute('aria-pressed', String(paused))
    pause.addEventListener('click', toggle)
    stops.push(() => pause.removeEventListener('click', toggle))
  }
  stops.push(
    onScreen(element, (now) => {
      visible = now
      schedule()
    }),
    () => clearTimeout(timer),
  )
  return () => stops.forEach((stop) => stop())
}

/** The receipt prints by itself while the page scrolls, which is all CSS. This
 * prints it again when the button with `data-pds-print` in the same section is
 * pressed. */
export const receipt: Behavior = (element) => {
  const again = (
    element.closest('section') ?? element.parentElement
  )?.querySelector<HTMLElement>('[data-pds-print]')
  if (!again) return NOTHING
  const print = () => {
    if (!reducedMotion()) replay(element, 'data-printing')
  }
  again.addEventListener('click', print)
  return () => again.removeEventListener('click', print)
}

/** How close to the edge of its section a sticker may come. It tilts further
 * once it is let go, and its corners would stick out by about this much. */
const EDGE_PX = 16

/** Slaps the sticker on when it is first seen, and lets a mouse carry it around
 * its own section. A finger keeps scrolling the page. */
export const sticker: Behavior = (element) => {
  let x = 0
  let y = 0
  let grab: { x: number; y: number } | null = null

  const down = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    event.preventDefault()
    grab = { x: event.clientX - x, y: event.clientY - y }
    element.setPointerCapture(event.pointerId)
    element.removeAttribute('data-landing')
    element.setAttribute('data-held', '')
  }
  const move = (event: PointerEvent) => {
    if (!grab) return
    const box = (
      element.closest('section') ?? element.parentElement
    )?.getBoundingClientRect()
    const me = element.getBoundingClientRect()
    let nextX = event.clientX - grab.x
    let nextY = event.clientY - grab.y
    if (box) {
      // Where it would sit with no offset at all, so it stays in its section.
      const left = me.left - x
      const top = me.top - y
      nextX = clamp(
        nextX,
        box.left + EDGE_PX - left,
        box.right - EDGE_PX - me.width - left,
      )
      nextY = clamp(
        nextY,
        box.top + EDGE_PX - top,
        box.bottom - EDGE_PX - me.height - top,
      )
    }
    x = nextX
    y = nextY
    element.style.setProperty('--x', `${x}px`)
    element.style.setProperty('--y', `${y}px`)
  }
  const drop = () => {
    grab = null
    element.removeAttribute('data-held')
  }
  // Its section has another shape now, so it goes back to where it was stuck.
  const home = () => {
    x = 0
    y = 0
    element.style.removeProperty('--x')
    element.style.removeProperty('--y')
  }
  addEventListener('resize', home)
  element.addEventListener('pointerdown', down)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerup', drop)
  element.addEventListener('pointercancel', drop)

  let landed = reducedMotion() || element.hasAttribute('data-landed')
  if (!landed) element.setAttribute('data-waiting', '')
  const unwatch = onScreen(element, (visible) => {
    if (!visible || landed) return
    landed = true
    element.setAttribute('data-landed', '')
    element.removeAttribute('data-waiting')
    element.setAttribute('data-landing', '')
  })
  return () => {
    unwatch()
    element.removeAttribute('data-waiting')
    removeEventListener('resize', home)
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerup', drop)
    element.removeEventListener('pointercancel', drop)
  }
}

/** Never lets the lower bound win over the upper one, which happens when the
 * sticker is taller than what holds it. */
function clamp(value: number, min: number, max: number): number {
  return max < min ? value : Math.min(max, Math.max(min, value))
}

/** The Copy button of a code block. Copies what is on screen, without the shell
 * prompts, and says so for two seconds. */
export const copy: Behavior = (element) => {
  const action = element.querySelector<HTMLElement>('.pds-copy')
  const code = element.querySelector('pre')
  if (!action || !code) return NOTHING
  const label = action.textContent
  const done = action.dataset.done ?? label
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = async () => {
    const text = element.dataset.copy ?? code.textContent
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Blocked or not focused: select it, so one shortcut finishes the job.
      getSelection()?.selectAllChildren(code)
      return
    }
    action.textContent = done
    clearTimeout(timer)
    timer = setTimeout(() => (action.textContent = label), 2000)
  }
  action.addEventListener('click', run)
  return () => {
    clearTimeout(timer)
    action.textContent = label
    action.removeEventListener('click', run)
  }
}

export interface Bar {
  /** `flow`: in its own place, at the top of the page. `away`: it left with the
   * page. `in`: it came back. `out`: it is leaving again. */
  place: 'flow' | 'away' | 'in' | 'out'
  /** Where the reader last turned around. */
  mark: number
}

/** How far up brings the bar back, and how far down sends it off. A thumb is
 * never perfectly still, so neither is zero. */
const BACK_UP = 24
const ONWARD = 8

/** Where the bar belongs once the page is at `y`. `height` is its own. */
export function moveBar({ place, mark }: Bar, y: number, height: number): Bar {
  if (y <= 0) return { place: 'flow', mark: 0 }
  if (place === 'in') {
    const highest = Math.min(mark, y)
    // While its own place is in sight, leaving would show the hole.
    return y > height && y - highest > ONWARD
      ? { place: 'out', mark: y }
      : { place, mark: highest }
  }
  if (y <= height) return { place: 'flow', mark: y }
  if (place === 'flow') return { place: 'away', mark: y }
  const lowest = Math.max(mark, y)
  return lowest - y > BACK_UP
    ? { place: 'in', mark: y }
    : { place, mark: lowest }
}

/** The top bar leaves with the page. Scrolling up a little brings it back, and
 * scrolling on sends it off. This only says where it is, in `data-bar`: the
 * styles use it where the links are a menu. */
export const bar: Behavior = (element) => {
  let now: Bar = { place: 'flow', mark: 0 }
  let jumped = false

  const move = (next: Bar) => {
    now = next
    if (next.place === 'flow') element.removeAttribute('data-bar')
    else element.setAttribute('data-bar', next.place)
  }
  const follow = () => {
    const { scrollHeight } = document.documentElement
    // Without the bounce a phone adds at both ends.
    const y = Math.max(0, Math.min(scrollY, scrollHeight - innerHeight))
    const height = element.offsetHeight

    const menu = element.querySelector('details[open]:not([data-closing])')
    if (menu) {
      // Opened at the top, it leaves with the page, and then it is closed.
      const sheet = menu.querySelector('nav')?.getBoundingClientRect()
      if (now.place !== 'flow' || !sheet || sheet.bottom > 0) return
      menu.removeAttribute('open')
    }
    if (!jumped || y <= height) move(moveBar(now, y, height))
    // A link to a section scrolls too, and the bar would cover its heading.
    else move({ place: now.place === 'flow' ? 'away' : 'out', mark: y })
    jumped = false
  }
  const click = ({ target }: Event) => {
    const link = (target as Element).closest?.<HTMLAnchorElement>(
      'a[href*="#"]',
    )
    if (link?.pathname === location.pathname) jumped = true
  }
  // Somebody who comes back to it with the keyboard has to see it.
  const focus = () => {
    if (now.place === 'away' || now.place === 'out')
      move({ place: 'in', mark: now.mark })
  }

  follow()
  addEventListener('scroll', follow, { passive: true })
  document.addEventListener('click', click)
  element.addEventListener('focusin', focus)
  return () => {
    removeEventListener('scroll', follow)
    document.removeEventListener('click', click)
    element.removeEventListener('focusin', focus)
  }
}

/** How much faster the menu closes than it opens. */
const CLOSING = 1.7

/** The header menu is a native <details>. This adds what those leave out: it
 * closes with the movement it opened with, played backwards, and Escape or
 * following a link inside it close it too. */
export const menu: Behavior = (element) => {
  const isOpen = () => element.hasAttribute('open')
  const isClosing = () => element.hasAttribute('data-closing')

  // Turns around whatever is moving, from where it is. Under reduced motion
  // there is nothing to play, and the menu is simply there or not.
  const play = (rate: number) =>
    (element.querySelector('nav')?.getAnimations({ subtree: true }) ?? []).map(
      (movement) => {
        movement.playbackRate = rate
        movement.play()
        return movement.finished
      },
    )
  const open = () => {
    element.removeAttribute('data-closing')
    play(1)
  }
  const close = async () => {
    if (!isOpen() || isClosing()) return
    element.setAttribute('data-closing', '')
    await Promise.allSettled(play(-CLOSING))
    // Pressed again on the way: it is open.
    if (!isClosing()) return
    element.removeAttribute('open')
    element.removeAttribute('data-closing')
  }

  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isOpen()) return
    void close()
    element.querySelector('summary')?.focus()
  }
  const click = (event: Event) => {
    const target = event.target as Element
    if (target.closest('a')) return void close()
    if (!target.closest('summary') || !isOpen()) return
    // The browser would hide it at once.
    event.preventDefault()
    if (isClosing()) open()
    else void close()
  }
  // A browser may keep the movement of a closed <details> where it ended.
  const toggle = () => {
    if (isOpen()) open()
  }
  document.addEventListener('keydown', key)
  element.addEventListener('click', click)
  element.addEventListener('toggle', toggle)
  return () => {
    document.removeEventListener('keydown', key)
    element.removeEventListener('click', click)
    element.removeEventListener('toggle', toggle)
  }
}

const BEHAVIORS = { columns, receipt, sticker, copy, bar, menu } as const
export type BehaviorName = keyof typeof BEHAVIORS

const running = new WeakMap<Element, Stop>()

/** Starts one behaviour on one element, once. A hydrated component and a page
 * script can both ask for it. */
export function startBehavior(name: BehaviorName, element: HTMLElement): Stop {
  if (running.has(element)) return NOTHING
  const stop = BEHAVIORS[name](element)
  const once = () => {
    if (running.get(element) !== once) return
    running.delete(element)
    stop()
  }
  running.set(element, once)
  return once
}

/** Starts everything marked with `data-pds` under `root`, and returns one
 * function that stops what this call started. Safe to call again after a
 * client-side navigation. */
export function startBehaviors(root: ParentNode = document): Stop {
  const stops = Array.from(
    root.querySelectorAll<HTMLElement>('[data-pds]'),
    (element) => {
      const name = element.dataset.pds
      return name && name in BEHAVIORS
        ? startBehavior(name as BehaviorName, element)
        : NOTHING
    },
  )
  return () => stops.forEach((stop) => stop())
}
