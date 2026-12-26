// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Walking in through the glasses: both lenses light up with a terminal, the
 * head comes closer and straightens, and the lens becomes the screen.
 *
 * What you see through the lens is the real terminal. The page you leave is
 * kept as a picture while the terminal opens underneath, and then the browser
 * paints one into the other (a view transition): the terminal is never moved
 * or scaled itself, so nothing in it measures itself at the wrong size.
 */
import { BUST_SIZE, LENSES, LENS_TILT, lensMiddle } from './lenses'
import { prefersReducedMotion } from './reduced-motion'

const WALK_MS = 980
const STEPS = 40
/** The terminal is asked for at most this long before the page leaves anyway. */
const OPEN_MS = 4000
/** Enough for the board to draw its first panels. */
const SETTLE_MS = 320

type Look = {
  width: number
  height: number
  middle: [number, number]
  /** How small the screen is when it just covers the lens. */
  size: number
  outline: (grow: number) => string
}

const frame = () =>
  new Promise<void>((done) => requestAnimationFrame(() => done()))
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

const inOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

/** The near lens of a bust on the page, as a window onto the whole screen. */
function lookThrough(bust: Element): Look {
  const box = bust.getBoundingClientRect()
  const drawn = box.width / BUST_SIZE
  const width = window.innerWidth
  const height = window.innerHeight
  const lens = LENSES[0]
  const [cx, cy] = lensMiddle(lens)
  // The outline as it would be with the head held straight.
  const straight = lens.map(([x, y]) => {
    const dx = (x - cx) * drawn
    const dy = (y - cy) * drawn
    const cos = Math.cos(-LENS_TILT)
    const sin = Math.sin(-LENS_TILT)
    return [dx * cos - dy * sin, dx * sin + dy * cos]
  })
  const reach = (axis: 0 | 1) =>
    2 * Math.max(...straight.map((point) => Math.abs(point[axis])))
  const size = 1.03 * Math.max(reach(0) / width, reach(1) / height)
  return {
    width,
    height,
    middle: [box.left + cx * drawn, box.top + cy * drawn],
    size,
    outline: (grow) =>
      `polygon(${straight
        .map(
          ([x, y]) =>
            `${(width / 2 + (x / size) * grow).toFixed(1)}px ${(height / 2 + (y / size) * grow).toFixed(1)}px`,
        )
        .join(',')})`,
  }
}

/** The head comes closer; the screen stays in its lens until it is all there is. */
function walkFrames({ width, height, middle, size, outline }: Look): {
  head: Array<Keyframe>
  screen: Array<Keyframe>
} {
  const [cx, cy] = middle
  const head: Array<Keyframe> = []
  const screen: Array<Keyframe> = []
  for (let i = 0; i <= STEPS; i++) {
    const at = inOut(i / STEPS)
    const zoom = Math.exp(Math.log(1 / size) * at)
    const pull = 1 - Math.pow(1 - at, 1.6)
    const x = cx + (width / 2 - cx) * pull
    const y = cy + (height / 2 - cy) * pull
    const open = Math.max(0, (at - 0.7) / 0.3)
    head.push({
      transform: `translate(${x}px, ${y}px) rotate(${-LENS_TILT * at}rad) scale(${zoom}) translate(${-cx}px, ${-cy}px)`,
    })
    screen.push({
      transform: `translate(${x}px, ${y}px) rotate(${LENS_TILT * (1 - at)}rad) scale(${size * zoom}) translate(${-width / 2}px, ${-height / 2}px)`,
      clipPath: outline(1 + 1.9 * Math.pow(open, 1.6)),
    })
  }
  return { head, screen }
}

/** Until the terminal is on the page and has had a moment to draw. */
async function terminalOpen(): Promise<void> {
  const last = performance.now() + OPEN_MS
  while (performance.now() < last) {
    if (document.querySelector('[data-terminal-shell]')) {
      await wait(SETTLE_MS)
      return
    }
    await frame()
  }
}

/** What stood on the page goes first: the receipt tears off, the words slide. */
function clearTheWay(page: HTMLElement): void {
  for (const words of page.querySelectorAll('[data-leaves]')) {
    words.animate(
      [
        { translate: '0 0', opacity: 1 },
        { translate: '-46px 0', opacity: 0 },
      ],
      { duration: 200, delay: 40, easing: 'ease-in', fill: 'both' },
    )
  }
  for (const paper of page.querySelectorAll('[data-tears]')) {
    paper.animate(
      [
        { translate: '0 0', rotate: '0deg' },
        { translate: '0 -16px', rotate: '-1deg', offset: 0.2 },
        { translate: `40px ${window.innerHeight + 80}px`, rotate: '19deg' },
      ],
      { duration: 560, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'both' },
    )
  }
  for (const lenses of page.querySelectorAll('[data-lenses]')) {
    lenses.animate(
      [
        { opacity: 0, filter: 'brightness(2.6)' },
        { opacity: 1, filter: 'none' },
      ],
      { duration: 420, easing: 'ease-out', fill: 'both' },
    )
  }
}

/**
 * Leave `page` (which holds a bust and fills the window) for the terminal.
 * `open` opens it, underneath. Without a bust, or for someone who asked for
 * less movement, the terminal simply opens.
 */
export async function walkIn(
  page: HTMLElement | null,
  open: () => Promise<unknown> | unknown,
): Promise<void> {
  const bust = page?.querySelector('[data-bust]')
  if (!page || !bust || prefersReducedMotion()) {
    await open()
    return
  }
  const look = lookThrough(bust)
  const picture = page.cloneNode(true) as HTMLElement
  picture.classList.add('entry-still')
  picture.setAttribute('aria-hidden', 'true')
  picture.inert = true
  Object.assign(picture.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483000',
  })
  document.body.append(picture)
  try {
    clearTheWay(picture)
    const cleared = wait(460)
    await open()
    await Promise.all([terminalOpen(), cleared])
    await throughTheLens(picture, look)
  } finally {
    picture.remove()
    delete document.documentElement.dataset.walkIn
  }
}

async function throughTheLens(picture: HTMLElement, look: Look) {
  const { head, screen } = walkFrames(look)
  const timing = { duration: WALK_MS, easing: 'linear', fill: 'both' } as const
  if (typeof document.startViewTransition !== 'function') {
    // An older browser cannot paint one page into another: the head comes
    // closer and fades into the terminal behind it.
    picture.style.transformOrigin = '0 0'
    picture.animate(head, timing)
    await picture.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: WALK_MS * 0.4,
      delay: WALK_MS * 0.45,
      fill: 'both',
    }).finished
    return
  }
  const root = document.documentElement
  root.dataset.walkIn = ''
  const change = document.startViewTransition(() => picture.remove())
  try {
    await change.ready
  } catch {
    // The window went to the background: it is simply open.
    return
  }
  root.animate(head, {
    ...timing,
    pseudoElement: '::view-transition-old(root)',
  })
  root.animate(screen, {
    ...timing,
    pseudoElement: '::view-transition-new(root)',
  })
  root.animate(
    [{ scale: '1' }, { scale: '1.014', offset: 0.35 }, { scale: '1' }],
    {
      duration: 300,
      delay: WALK_MS,
      easing: 'ease-out',
      pseudoElement: '::view-transition-new(root)',
    },
  )
  await change.finished
}
