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
import { SKY_MS, nightSky } from './constellation.ts'
import type { Place } from './constellation.ts'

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
    const sheet = menu?.querySelector('nav') ?? element.querySelector(DROPPED)
    if (sheet) {
      // Opened at the top, it leaves with the page, and then it is closed.
      const { bottom } = sheet.getBoundingClientRect()
      if (now.place !== 'flow' || bottom > 0) return
      menu?.removeAttribute('open')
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

/** A panel of the top bar that is open and not on its way out. */
const DROPPED = '.pds-drop[data-open]:not([data-closing])'

/** The pointer has to stay this long on a name before its panel opens. */
const REACH_MS = 70
/** On the way into an open panel it may cross other names. */
const CROSS_MS = 140
/** And it may leave everything for a moment. */
const LEAVE_MS = 260
/** A press right after the panel opened under the pointer meant to open it. */
const MEANT_MS = 500
/** With the bar over the page, the panel goes when the reader scrolls on. */
const ONWARD_PANEL = 60

const POUR = 'cubic-bezier(0.3, 0.6, 0.2, 1)'
const DROP = 'cubic-bezier(0.2, 1.3, 0.4, 1)'
const SETTLE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

/** What is in a panel, one thing after the other. */
const partsOf = (panel: HTMLElement) =>
  Array.from(panel.querySelectorAll<HTMLElement>(':scope > ul > li'))

/** A panel opens out of its name, and what is in it falls into place. */
function dropDown(name: HTMLElement, panel: HTMLElement): Array<Animation> {
  if (reducedMotion()) return []
  const box = panel.getBoundingClientRect()
  const tab = name.getBoundingClientRect()
  const corner = getComputedStyle(panel).borderRadius
  const shut = `inset(0 ${box.right - tab.right}px 100% ${tab.left - box.left}px round 0px)`
  return [
    panel.animate(
      [{ clipPath: shut }, { clipPath: `inset(0 round ${corner})` }],
      {
        duration: 420,
        easing: POUR,
        fill: 'both',
      },
    ),
    ...partsOf(panel).map((part, place) =>
      part.animate(
        [
          { opacity: 0, transform: 'translateY(-48px) rotate(-3deg)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 460,
          delay: 40 + 35 * place,
          easing: DROP,
          fill: 'both',
        },
      ),
    ),
  ]
}

/** From one panel to the next the ground stays, and what is on it goes by like a
 * train: the old tiles leave on one side while the new ones come in on the
 * other. `way` is 1 when the new name is further to the right. */
function goBy(old: HTMLElement, panel: HTMLElement, way: number) {
  if (reducedMotion()) return { leaving: [], coming: [] }
  const across = `${-way * panel.clientWidth}px`
  const move = (from: HTMLElement, wait: number, frames: Array<Keyframe>) =>
    Array.from(from.querySelectorAll(':scope > ul'), ({ children }) =>
      Array.from(children, (part, place) =>
        part.animate(frames, {
          duration: 440,
          // Never faster than the one in front, or they would run into it.
          delay: wait + 16 * (way > 0 ? place : children.length - 1 - place),
          easing: SETTLE,
          fill: 'both',
        }),
      ),
    ).flat()
  return {
    leaving: move(old, 0, [{ translate: '0' }, { translate: across }]),
    coming: move(panel, 64, [
      { translate: `${way * panel.clientWidth}px` },
      { translate: '0' },
    ]),
  }
}

/** The names of the top bar. One pill follows the pointer from name to name and
 * takes the colour of the page each one opens, its `--hue`. The page the reader
 * is on has a pill of its own, so there it steps aside.
 *
 * Under a name with a panel the pill opens into the panel: when a pointer rests
 * on it, on a press, and with the arrow down. Escape, a press elsewhere, going
 * on with the keyboard or the pointer, and scrolling on send it back. */
export const links: Behavior = (element) => {
  const pill = document.createElement('span')
  pill.className = 'pds-header-pill'
  pill.setAttribute('aria-hidden', 'true')
  element.append(pill)
  element.setAttribute('data-pill', '')

  const header = element.closest<HTMLElement>('.pds-header')
  const names = Array.from(
    element.querySelectorAll<HTMLElement>('.pds-header-name'),
  )
  const panelOf = (name: HTMLElement | undefined) =>
    name?.parentElement?.querySelector<HTMLElement>('.pds-drop') ?? undefined

  /** The name whose panel is open. */
  let open: HTMLElement | undefined
  let openedAt = 0
  let scrolledAt = 0
  /** What is moving in each panel, so it can be turned around. */
  const moving = new Map<HTMLElement, Array<Animation>>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = (what: () => void, ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(what, ms)
  }

  const leave = () => pill.removeAttribute('data-on')
  const cover = (name: HTMLElement) => {
    if (name.hasAttribute('aria-current')) return leave()
    // It appears where the pointer is, and only from there on it travels.
    const arrives = !pill.hasAttribute('data-on')
    pill.toggleAttribute('data-still', arrives)
    pill.style.width = `${name.offsetWidth}px`
    pill.style.translate = `${name.offsetLeft}px ${name.offsetTop}px`
    pill.style.setProperty(
      '--hue',
      getComputedStyle(name).getPropertyValue('--hue'),
    )
    if (arrives) {
      void pill.offsetWidth
      pill.removeAttribute('data-still')
    }
    pill.setAttribute('data-on', '')
  }

  /** Waits for what moves in a panel, unless something else begins there. */
  const through = async (panel: HTMLElement, moves: Array<Animation>) => {
    moving.set(panel, moves)
    await Promise.allSettled(moves.map(({ finished }) => finished))
    return moving.get(panel) === moves
  }
  const still = (panel: HTMLElement) => {
    for (const move of moving.get(panel) ?? []) move.cancel()
    moving.delete(panel)
  }
  const hide = (panel: HTMLElement) => {
    for (const mark of ['data-open', 'data-closing', 'data-leaving'])
      panel.removeAttribute(mark)
    still(panel)
  }

  const show = (name: HTMLElement) => {
    clearTimeout(timer)
    const panel = panelOf(name)
    if (!panel || open === name) return
    const before = open
    open = name
    openedAt = performance.now()
    scrolledAt = scrollY
    name.setAttribute('aria-expanded', 'true')
    header?.setAttribute('data-dropped', '')
    pill.setAttribute('data-tab', '')
    cover(name)

    const old = panelOf(before)
    if (before && old) {
      const way = names.indexOf(name) > names.indexOf(before) ? 1 : -1
      before.setAttribute('aria-expanded', 'false')
      hide(panel)
      panel.setAttribute('data-open', '')
      still(old)
      old.setAttribute('data-leaving', '')
      const { leaving, coming } = goBy(old, panel, way)
      void through(old, leaving).then((last) => last && hide(old))
      void through(panel, coming)
      return
    }
    // On its way out: it turns around.
    const back = panel.hasAttribute('data-closing')
    panel.removeAttribute('data-closing')
    panel.setAttribute('data-open', '')
    if (!back) return void through(panel, dropDown(name, panel))
    const moves = moving.get(panel) ?? []
    for (const move of moves) {
      move.updatePlaybackRate(1)
      move.play()
    }
    void through(panel, [...moves])
  }

  const close = async () => {
    clearTimeout(timer)
    const name = open
    const panel = panelOf(name)
    if (!name || !panel) return
    open = undefined
    name.setAttribute('aria-expanded', 'false')
    header?.removeAttribute('data-dropped')
    pill.removeAttribute('data-tab')
    // Halfway open it turns around. A panel that took over from another one has
    // not opened out of its name yet, so that is what it goes back through.
    let moves = moving.get(panel) ?? []
    if (!moves.some(({ playState }) => playState === 'running')) {
      still(panel)
      moves = dropDown(name, panel)
      for (const move of moves) move.finish()
    }
    panel.setAttribute('data-closing', '')
    for (const move of moves) {
      move.updatePlaybackRate(GOING_BACK)
      move.play()
    }
    if (await through(panel, [...moves])) hide(panel)
  }

  const nameAt = (target: EventTarget | null) =>
    (target as Element | null)?.closest<HTMLElement>('.pds-header-name') ??
    undefined

  const over = ({ target, pointerType }: PointerEvent) => {
    if (pointerType === 'touch') return
    const name = nameAt(target)
    // In a panel, or in the gap between two names, which belongs to the one
    // that was left.
    if (!name || name === open) {
      if (open) clearTimeout(timer)
      return
    }
    const go = () => {
      if (panelOf(name)) return show(name)
      void close()
      cover(name)
    }
    if (open) return soon(go, CROSS_MS)
    cover(name)
    if (panelOf(name)) soon(go, REACH_MS)
    else clearTimeout(timer)
  }
  const out = ({ pointerType }: PointerEvent) => {
    if (pointerType === 'touch') return
    clearTimeout(timer)
    if (!open) return leave()
    // Somebody is in there with the keyboard.
    if (element.querySelector('.pds-drop :focus-visible')) return
    soon(() => {
      void close()
      leave()
    }, LEAVE_MS)
  }
  const press = ({ target }: Event) => {
    const name = nameAt(target)
    if (!name || !panelOf(name)) return
    if (open !== name) return show(name)
    if (performance.now() - openedAt < MEANT_MS) return
    void close()
    if (!name.matches(':hover')) leave()
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      const name = open
      const inside = element.contains(document.activeElement)
      void close()
      leave()
      if (inside) name.focus()
    }
    const name = nameAt(event.target)
    if (event.key !== 'ArrowDown' || !name || !panelOf(name)) return
    event.preventDefault()
    show(name)
    panelOf(name)?.querySelector('a')?.focus()
  }
  const elsewhere = ({ target }: Event) => {
    if (!open || element.contains(target as Node)) return
    void close()
    leave()
  }
  // A press on another name focuses it too, and that one changes the panel.
  const goOn = ({ target }: Event) => {
    const there = target as Element
    if (!open || open.parentElement?.contains(there)) return
    if (!there.matches(':focus-visible')) return
    void close()
    leave()
  }
  const scrolled = () => {
    if (!open) return
    const gone = (panelOf(open)?.getBoundingClientRect().bottom ?? 0) <= 0
    const fixed = header?.dataset.bar !== undefined
    if (!gone && !(fixed && Math.abs(scrollY - scrolledAt) > ONWARD_PANEL))
      return
    void close()
    leave()
  }
  // The pictures come when a hand is near, not with every page.
  const fetchPictures = () => {
    for (const image of element.querySelectorAll('img')) image.loading = 'eager'
  }

  element.addEventListener('pointerover', over)
  element.addEventListener('pointerleave', out)
  element.addEventListener('click', press)
  element.addEventListener('pointerenter', fetchPictures, { once: true })
  element.addEventListener('focusin', fetchPictures, { once: true })
  document.addEventListener('keydown', key)
  document.addEventListener('pointerdown', elsewhere)
  document.addEventListener('focusin', goOn)
  addEventListener('scroll', scrolled, { passive: true })
  return () => {
    clearTimeout(timer)
    element.removeEventListener('pointerover', over)
    element.removeEventListener('pointerleave', out)
    element.removeEventListener('click', press)
    element.removeEventListener('pointerenter', fetchPictures)
    element.removeEventListener('focusin', fetchPictures)
    document.removeEventListener('keydown', key)
    document.removeEventListener('pointerdown', elsewhere)
    document.removeEventListener('focusin', goOn)
    removeEventListener('scroll', scrolled)
    for (const name of names) {
      const panel = panelOf(name)
      if (panel) hide(panel)
      if (panel) name.setAttribute('aria-expanded', 'false')
    }
    header?.removeAttribute('data-dropped')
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

/** The night that a finger brought stays this long after it. */
const NIGHT_STAYS_MS = 1700

/** The GitHub link. While the pointer or the keyboard is on it, night opens out
 * of the star next to the count, and a constellation is drawn through it: see
 * constellation.ts. In the menu of a phone that happens on the press and over
 * all of the menu, because until then somebody may be looking for another name.
 * `data-star` says how far it is, for frame.css. Without a count there is no
 * star, and nothing to open. */
export const star: Behavior = (element) => {
  const mark = element.querySelector('svg')
  const count = mark?.parentElement
  const name = count?.previousSibling
  if (!mark || !count || !name) return NOTHING
  const sheet = element.closest<HTMLElement>('.pds-menu-sheet')
  const details = sheet?.closest('details')
  const canvas = document.createElement('canvas')
  canvas.className = 'pds-sky'
  canvas.setAttribute('aria-hidden', 'true')
  ;(sheet ?? element).prepend(canvas)
  let timer: ReturnType<typeof setTimeout> | undefined

  const sky = nightSky(canvas, (stage) => {
    if (stage) element.dataset.star = stage
    else delete element.dataset.star
  })

  const measure = (): Place => {
    if (sheet) {
      // A low screen scrolls inside the menu, and the sky is what can be seen.
      canvas.style.top = `${sheet.scrollTop}px`
      canvas.style.height = `${sheet.clientHeight}px`
    }
    const box = canvas.getBoundingClientRect()
    const star = mark.getBoundingClientRect()
    const word = document.createRange()
    word.selectNode(name)
    const letters = word.getBoundingClientRect()
    // They are lower than their line.
    const trim = sheet ? letters.height * 0.2 : 0
    return {
      width: box.width,
      height: box.height,
      star: {
        x: star.left + star.width / 2 - box.left,
        // The middle of a star is a little below the middle of its drawing.
        y: star.top + star.height * 0.52 - box.top,
      },
      words: {
        left: letters.left - box.left,
        top: letters.top + trim - box.top,
        right: count.getBoundingClientRect().right - box.left,
        bottom: letters.bottom - trim - box.top,
      },
      unit: sheet ? Math.min(2.6, star.height / 10.5) : 1,
      tall: sheet !== null,
    }
  }

  const open = () => {
    clearTimeout(timer)
    // A whole menu that changes at once is a movement too.
    if (sheet && reducedMotion()) return
    sky.open(measure(), reducedMotion())
  }
  const close = () => {
    clearTimeout(timer)
    sky.close(reducedMotion())
  }

  const enter = (event: PointerEvent) => {
    if (sheet || event.pointerType === 'touch') return
    move(event)
    open()
  }
  const move = ({ clientX, clientY, pointerType }: PointerEvent) => {
    if (pointerType === 'touch' || reducedMotion()) return
    const { left, top, width, height } = element.getBoundingClientRect()
    sky.look(
      ((clientX - left) / width) * 2 - 1,
      ((clientY - top) / height) * 2 - 1,
    )
  }
  const down = ({ pointerType }: PointerEvent) => {
    if (sheet || pointerType === 'touch') open()
  }
  const leave = ({ pointerType }: PointerEvent) => {
    if (pointerType !== 'touch') return close()
    clearTimeout(timer)
    timer = setTimeout(close, NIGHT_STAYS_MS)
  }
  const focus = () => {
    if (!sheet && element.matches(':focus-visible')) open()
  }
  const toggle = () => {
    if (details?.open) return
    clearTimeout(timer)
    sky.clear()
  }
  element.addEventListener('pointerenter', enter)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerdown', down)
  element.addEventListener('pointerleave', leave)
  // It was a scroll, not a press.
  element.addEventListener('pointercancel', close)
  element.addEventListener('focus', focus)
  element.addEventListener('blur', close)
  details?.addEventListener('toggle', toggle)
  return () => {
    clearTimeout(timer)
    sky.clear()
    canvas.remove()
    element.removeEventListener('pointerenter', enter)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointerleave', leave)
    element.removeEventListener('pointercancel', close)
    element.removeEventListener('focus', focus)
    element.removeEventListener('blur', close)
    details?.removeEventListener('toggle', toggle)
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
    // GitHub takes a moment to come, and its night is seen first.
    if (link.hasAttribute('data-star'))
      await new Promise((done) => setTimeout(done, SKY_MS))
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
