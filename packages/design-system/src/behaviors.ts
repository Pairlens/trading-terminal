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
 * movement is in frame.css. */
export const bar: Behavior = (element) => {
  let now: Bar = { place: 'flow', mark: 0 }
  // On the way to a section. It ends when the page has stood still for a bit.
  let jump: ReturnType<typeof setTimeout> | undefined
  const jumping = () => {
    clearTimeout(jump)
    jump = setTimeout(() => (jump = undefined), 300)
  }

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
    if (jump) jumping()
    if (!jump || y <= height) move(moveBar(now, y, height))
    // A link to a section scrolls too, and the bar would cover its heading.
    else move({ place: now.place === 'flow' ? 'away' : 'out', mark: y })
  }
  const click = ({ target }: Event) => {
    const link = (target as Element).closest?.<HTMLAnchorElement>(
      'a[href*="#"]',
    )
    if (link?.pathname === location.pathname) jumping()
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
    clearTimeout(jump)
    removeEventListener('scroll', follow)
    document.removeEventListener('click', click)
    element.removeEventListener('focusin', focus)
  }
}

/** The links of the top bar. One pill follows the pointer from link to link and
 * takes the colour of the page each one opens, its `--hue`. The page the reader
 * is on has a pill of its own, so there it steps aside. */
export const links: Behavior = (element) => {
  const pill = document.createElement('span')
  pill.className = 'pds-header-pill'
  pill.setAttribute('aria-hidden', 'true')
  element.append(pill)
  element.setAttribute('data-pill', '')

  const leave = () => pill.removeAttribute('data-on')
  const follow = ({ target, pointerType }: PointerEvent) => {
    if (pointerType === 'touch') return
    const link = (target as Element).closest('a')
    // The gap between two links belongs to the one that was left.
    if (!link) return
    if (link.hasAttribute('aria-current')) return leave()
    // It appears where the pointer is, and only from there on it travels.
    const arrives = !pill.hasAttribute('data-on')
    pill.toggleAttribute('data-still', arrives)
    pill.style.width = `${link.offsetWidth}px`
    pill.style.translate = `${link.offsetLeft}px ${link.offsetTop}px`
    pill.style.setProperty(
      '--hue',
      getComputedStyle(link).getPropertyValue('--hue'),
    )
    if (arrives) {
      void pill.offsetWidth
      pill.removeAttribute('data-still')
    }
    pill.setAttribute('data-on', '')
  }
  element.addEventListener('pointerover', follow)
  element.addEventListener('pointerleave', leave)
  return () => {
    element.removeEventListener('pointerover', follow)
    element.removeEventListener('pointerleave', leave)
    element.removeAttribute('data-pill')
    pill.remove()
  }
}

/** How much faster something goes back than it came. */
const GOING_BACK = -1.7

/** Turns around every CSS animation in `element` whose name starts with `name`,
 * from where it is, and says when they are all through. Under reduced motion
 * there is nothing to play, and what they show is simply there or not. */
const play = (element: Element, name: string, rate: number) =>
  Promise.allSettled(
    element.getAnimations({ subtree: true }).map((movement) => {
      if (
        !(movement instanceof CSSAnimation) ||
        !movement.animationName.startsWith(name)
      )
        return
      movement.playbackRate = rate
      // Played back from its first moment, it would jump to its last one.
      if (rate < 0 && !movement.currentTime) movement.cancel()
      else movement.play()
      return movement.finished
    }),
  )

/** The star that a finger gave stays this long after it. */
const STAR_MS = 1400

/** The GitHub link. A star falls into the empty place next to the count while
 * the pointer or the keyboard is on it, and leaves the way it came. A finger is
 * never on a link without pressing it, so there it falls on the press. This only
 * says when, in `data-star`: the movement is in frame.css. */
export const star: Behavior = (element) => {
  // The block behind the link moves with it, and it belongs to the list.
  const all = element.closest('nav') ?? element
  let timer: ReturnType<typeof setTimeout> | undefined

  const give = () => {
    clearTimeout(timer)
    if (element.dataset.star === 'in') return
    element.dataset.star = 'in'
    void play(all, 'pds-star', 1)
  }
  const back = async () => {
    clearTimeout(timer)
    if (element.dataset.star !== 'in') return
    element.dataset.star = 'back'
    await play(all, 'pds-star', GOING_BACK)
    // The pointer may have come back on the way.
    if (element.dataset.star === 'back') delete element.dataset.star
  }

  const enter = ({ pointerType }: PointerEvent) => {
    if (pointerType !== 'touch') give()
  }
  const down = ({ pointerType }: PointerEvent) => {
    if (pointerType === 'touch') give()
  }
  const leave = ({ pointerType }: PointerEvent) => {
    if (pointerType !== 'touch') return void back()
    clearTimeout(timer)
    timer = setTimeout(back, STAR_MS)
  }
  const focus = () => {
    if (element.matches(':focus-visible')) give()
  }
  element.addEventListener('pointerenter', enter)
  element.addEventListener('pointerdown', down)
  element.addEventListener('pointerleave', leave)
  // It was a scroll, not a press.
  element.addEventListener('pointercancel', back)
  element.addEventListener('focus', focus)
  element.addEventListener('blur', back)
  return () => {
    clearTimeout(timer)
    delete element.dataset.star
    element.removeEventListener('pointerenter', enter)
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointerleave', leave)
    element.removeEventListener('pointercancel', back)
    element.removeEventListener('focus', focus)
    element.removeEventListener('blur', back)
  }
}

/** The header menu is a native <details>. This adds what those leave out: it
 * closes with the movement it opened with, played backwards, and Escape or
 * following a link inside it close it too. */
export const menu: Behavior = (element) => {
  const isOpen = () => element.hasAttribute('open')
  const isClosing = () => element.hasAttribute('data-closing')

  const open = () => {
    element.removeAttribute('data-closing')
    void play(element, 'pds-menu', 1)
  }
  const close = async () => {
    if (!isOpen() || isClosing()) return
    element.setAttribute('data-closing', '')
    await play(element, 'pds-menu', GOING_BACK)
    // Pressed again on the way: it is open.
    if (!isClosing()) return
    element.removeAttribute('open')
    element.removeAttribute('data-closing')
  }
  const follow = async (link: Element) => {
    // GitHub takes a moment to come, and the star is seen to land first.
    if (link.hasAttribute('data-star'))
      await Promise.allSettled(
        link.getAnimations({ subtree: true }).map(({ finished }) => finished),
      )
    await close()
  }

  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isOpen()) return
    void close()
    element.querySelector('summary')?.focus()
  }
  const click = (event: Event) => {
    const target = event.target as Element
    const link = target.closest('a')
    if (link) return void follow(link)
    if (!target.closest('summary') || !isOpen()) return
    // The browser would hide it at once.
    event.preventDefault()
    if (isClosing()) open()
    else void close()
  }
  // A browser may keep the movement of a closed <details> where it ended, and
  // the star of the GitHub link stops on its way out.
  const toggle = () => {
    if (isOpen()) open()
    else element.querySelector('[data-star]')?.removeAttribute('data-star')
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

/** How close the pointer comes before the shades drop, and how far it goes
 * before they are back up. In pixels, or in widths of a big logo. */
const CLOSE = 90
const GONE = 150
/** A pointer that only passes by the edge does not make them jump. */
const UP_MS = 380
/** Where people work around the logo, the pointer has to stay on it this long. */
export const REST_MS = 5000

/** Whether the shades are down once the pointer is `distance` pixels away from a
 * logo of this `width`. Between close and gone nothing changes. */
export function shadesDown(down: boolean, distance: number, width: number) {
  return down
    ? distance <= Math.max(GONE, width * 0.45)
    : distance < Math.max(CLOSE, width * 0.3)
}

/** The price in the lenses: how often it changes its mind, and how far a point
 * of it goes, in units of the drawing. */
const TICK_MS = 620
const SWING = 8

/** The logo. Its shades drop to show the eyes, which look at the pointer: when
 * it comes near, or with `data-peek="rest"` once it stayed on the logo itself.
 * With `data-open` the price in the lenses moves while the logo is on screen.
 * A finger does neither. */
export const logo: Behavior = (element) => {
  const drawing = element.querySelector('svg')
  if (!drawing) return NOTHING
  const patient = element.dataset.peek === 'rest'
  const stops: Array<Stop> = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  let pointer = { x: 0, y: 0 }

  const isDown = () => element.hasAttribute('data-down')
  const wait = (down: boolean, ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      element.toggleAttribute('data-down', down)
    }, ms)
  }
  const stay = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const look = (box: DOMRect) => {
    // The eyes are over the glasses, which are the left end of the logo.
    const glasses = Math.min(box.width, box.height * 3)
    const x = pointer.x - box.left - glasses / 2
    const y = pointer.y - box.top - box.height / 2
    const far = Math.max(Math.hypot(x, y), glasses * 0.8, 1)
    element.style.setProperty('--look-x', (x / far).toFixed(2))
    element.style.setProperty('--look-y', (y / far).toFixed(2))
  }
  const listen = <TName extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    name: TName,
    handler: (event: HTMLElementEventMap[TName]) => void,
  ) => {
    target.addEventListener(name, handler, { passive: true })
    stops.push(() => target.removeEventListener(name, handler))
  }

  const follow = () => {
    frame = 0
    const box = drawing.getBoundingClientRect()
    look(box)
    if (patient) return
    const x = Math.max(box.left - pointer.x, 0, pointer.x - box.right)
    const y = Math.max(box.top - pointer.y, 0, pointer.y - box.bottom)
    if (shadesDown(isDown(), Math.hypot(x, y), box.width)) {
      stay()
      element.setAttribute('data-down', '')
    } else if (isDown() && timer === undefined) wait(false, UP_MS)
  }
  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    pointer = { x: event.clientX, y: event.clientY }
    if (!frame) frame = requestAnimationFrame(follow)
  }
  const leave = () => {
    cancelAnimationFrame(frame)
    frame = 0
    if (patient) {
      stay()
      element.removeAttribute('data-down')
    } else if (isDown()) wait(false, UP_MS)
  }

  const reach = patient ? element : document.documentElement
  listen(reach, 'pointermove', move)
  listen(reach, 'pointerleave', leave)
  if (patient) {
    const begin = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') wait(true, REST_MS)
    }
    listen(element, 'pointerenter', begin)
    // Pressing it is using it, and the wait starts over.
    listen(element, 'pointerdown', (event) => {
      element.removeAttribute('data-down')
      begin(event)
    })
  }

  if (element.hasAttribute('data-open')) stops.push(openMarket(element))
  return () => {
    stops.forEach((stop) => stop())
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    element.removeAttribute('data-down')
  }
}

/** Moves the points of the price up and down, the way a price does. */
function openMarket(element: HTMLElement): Stop {
  // Each lens has its line twice: once to draw, once to cut out.
  const drawn = Array.from(
    element.querySelectorAll<SVGPolylineElement>('.pds-pairlens-price'),
  )
  const lines = drawn.slice(0, 2).map((line, lens) => {
    const points = Array.from(line.points, ({ x, y }) => ({ x, y }))
    return {
      copies: drawn.filter((_, n) => n % 2 === lens),
      points,
      at: points.map(() => 0),
      to: points.map(() => 0),
    }
  })
  let frame = 0
  let last = 0
  let turn = 0

  const step = (now: number) => {
    frame = requestAnimationFrame(step)
    // Thirty pictures a second are enough for something this small.
    if (now - last < 30) return
    const share = 1 - 0.8 ** Math.min((now - last) / 33, 4)
    last = now
    const turning = now > turn
    if (turning) turn = now + TICK_MS
    for (const { copies, points, at, to } of lines) {
      points.forEach(({ x, y }, n) => {
        // The first point hardly moves, and the last one mostly goes down, or
        // the line would leave the lens.
        if (turning)
          to[n] =
            n === points.length - 1
              ? Math.random() * 1.2 - 0.1
              : (Math.random() * 2 - 1) * (n ? 1 : 0.4)
        at[n] += (to[n] - at[n]) * share
        for (const line of copies) {
          const point = line.points.getItem(n)
          point.x = x
          point.y = y + at[n] * SWING
        }
      })
    }
  }
  const unwatch = onScreen(element, (visible) => {
    cancelAnimationFrame(frame)
    if (visible && !reducedMotion()) frame = requestAnimationFrame(step)
  })
  return () => {
    unwatch()
    cancelAnimationFrame(frame)
  }
}

const BEHAVIORS = {
  columns,
  receipt,
  sticker,
  copy,
  bar,
  links,
  star,
  menu,
  logo,
} as const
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
