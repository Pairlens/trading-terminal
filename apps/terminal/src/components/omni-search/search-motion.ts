// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How the search comes and goes.
 *
 * It opens out of its own button and folds back into it. When something is
 * opened, the coloured block leaves the window and lands where that thing now
 * is: the tab of the pair, the mark of the page on the rail.
 *
 * The window itself is gone the moment it is dismissed. What moves afterwards
 * is a stand-in on top of the page, so nothing here ever holds the terminal
 * back, and every function cleans up after itself.
 */
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

type Box = { x: number; y: number; width: number; height: number }

const boxOf = (node: Element): Box => node.getBoundingClientRect()

const place = (box: Box, radius: number): Keyframe => ({
  left: `${box.x}px`,
  top: `${box.y}px`,
  width: `${box.width}px`,
  height: `${box.height}px`,
  borderRadius: `${radius}px`,
})

const WINDOW_RADIUS = 26
const BUTTON_RADIUS = 10
const RISE = [{ transform: 'translateY(18px)', opacity: 0 }, {}]

function standIn(background: string): HTMLDivElement {
  const node = document.createElement('div')
  node.className = 'search-stand-in'
  node.style.background = background
  document.body.append(node)
  return node
}

/** The search button of the page in front, when it has one. */
function searchButton(): HTMLElement | null {
  const button = document.querySelector<HTMLElement>('[data-search-button]')
  return button && button.getClientRects().length > 0 ? button : null
}

/** Grow the window out of its button. Returns what stops it half way. */
export function growOut(win: HTMLElement): () => void {
  if (prefersReducedMotion()) return () => {}
  const button = searchButton()
  if (!button) {
    win.animate([{ transform: 'scale(.97)', opacity: 0 }, {}], {
      duration: 140,
      easing: 'ease-out',
    })
    return () => {}
  }

  const box = standIn('var(--float)')
  // Seen through, not hidden: the first letters are typed before it is open.
  win.style.opacity = '0'
  box.animate(
    [place(boxOf(button), BUTTON_RADIUS), place(boxOf(win), WINDOW_RADIUS)],
    { duration: 240, easing: 'cubic-bezier(.25,.9,.25,1)', fill: 'forwards' },
  )
  const arrive = () => {
    box.remove()
    win.style.opacity = ''
    win.querySelectorAll('.search-heading, .search-row').forEach((row, i) => {
      if (i > 11) return
      row.animate(RISE, {
        duration: 220,
        delay: i * 14,
        easing: 'cubic-bezier(.2,.9,.2,1)',
        fill: 'backwards',
      })
    })
    win
      .querySelector('.search-block')
      ?.animate(
        [{ transform: 'translateX(-26px) scaleX(.9)', opacity: 0 }, {}],
        {
          duration: 280,
          delay: 40,
          easing: 'cubic-bezier(.2,1.2,.3,1)',
          fill: 'backwards',
        },
      )
    win
      .querySelector('.search-mark')
      ?.animate(
        [
          { clipPath: 'inset(0 100% 0 0)' },
          { clipPath: 'inset(-30px 0 -30px 0)' },
        ],
        { duration: 220, easing: 'ease-out' },
      )
  }
  const timer = setTimeout(arrive, 215)
  return () => {
    clearTimeout(timer)
    box.remove()
    win.style.opacity = ''
  }
}

/** Give the page back its light, over `duration`. */
function lift(veil: HTMLElement | null, duration: number): void {
  if (!veil) return
  const ghost = standIn(getComputedStyle(veil).backgroundColor)
  ghost.style.inset = '0'
  ghost.style.pointerEvents = 'none'
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration,
    fill: 'forwards',
  }).onfinish = () => ghost.remove()
}

/** Fold the window back into its button. Call it while it still stands. */
export function foldBack(win: HTMLElement | null): void {
  if (!win || prefersReducedMotion()) return
  lift(document.querySelector<HTMLElement>('.search-veil'), 180)
  const from = boxOf(win)
  const button = searchButton()
  const box = standIn('var(--float)')
  const move = button
    ? box.animate(
        [place(from, WINDOW_RADIUS), place(boxOf(button), BUTTON_RADIUS)],
        { duration: 200, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      )
    : box.animate(
        [
          { ...place(from, WINDOW_RADIUS), opacity: 1 },
          {
            ...place(from, WINDOW_RADIUS),
            opacity: 0,
            transform: 'scale(.97)',
          },
        ],
        { duration: 130, fill: 'forwards' },
      )
  move.onfinish = () => box.remove()
}

/** How long a page may take to draw the place the block is flying to. */
const LANDING_WAIT_MS = 500
const FLIGHT_MS = 430

/**
 * The coloured block leaves with what was opened. Call it while the window
 * still stands; the returned function is told where to look for the landing
 * once the terminal has moved on. `null` means it has no place of its own.
 */
export function takeOff(
  win: HTMLElement | null,
  color: string,
): (landing: (() => HTMLElement | null) | null) => void {
  if (!win || prefersReducedMotion()) return () => {}
  const block = win.querySelector('.search-block')
  const from = boxOf(block && block.getClientRects().length > 0 ? block : win)
  const face = win.querySelector('.search-row[data-on] > :first-child')
  const whole = boxOf(win)
  const veil = document.querySelector<HTMLElement>('.search-veil')

  return (landing) => {
    lift(veil?.isConnected ? veil : null, landing ? 260 : 130)
    if (!landing) {
      const box = standIn('var(--float)')
      box.animate(
        [
          { ...place(whole, WINDOW_RADIUS), opacity: 1 },
          {
            ...place(whole, WINDOW_RADIUS),
            opacity: 0,
            transform: 'scale(.97)',
          },
        ],
        { duration: 130, fill: 'forwards' },
      ).onfinish = () => box.remove()
      return
    }

    const flyer = standIn(color)
    Object.assign(flyer.style, place(from, 22))
    if (face) {
      const picture = face.cloneNode(true) as HTMLElement
      picture.style.scale = '2.1'
      flyer.append(picture)
    }
    const start = performance.now()
    const look = () => {
      const target = landing()
      if (!target) {
        if (performance.now() - start < LANDING_WAIT_MS) {
          requestAnimationFrame(look)
          return
        }
        flyer.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 130,
          fill: 'forwards',
        }).onfinish = () => flyer.remove()
        return
      }
      const to = boxOf(target)
      const timing: KeyframeAnimationOptions = {
        duration: FLIGHT_MS,
        easing: 'cubic-bezier(.5,0,.15,1)',
        fill: 'forwards',
      }
      flyer.firstElementChild?.animate(
        [{ scale: '2.1' }, { scale: `${Math.min(18, to.height * 0.6) / 28}` }],
        timing,
      )
      flyer.animate(
        [place(from, 22), place(to, BUTTON_RADIUS)],
        timing,
      ).onfinish = () => {
        flyer.remove()
        target.animate(
          [
            { transform: 'scale(1.14,.86)' },
            { transform: 'scale(.96,1.06)', offset: 0.5 },
            { transform: 'none' },
          ],
          { duration: 260, easing: 'ease-out' },
        )
      }
    }
    requestAnimationFrame(look)
  }
}

/** A chain that has answered jumps from the last line to its own heading. */
export function hop(logo: Element, from: Box, to: HTMLElement): void {
  if (prefersReducedMotion()) return
  const end = boxOf(to)
  const jumper = standIn('none')
  const picture = logo.cloneNode(true) as HTMLElement
  picture.removeAttribute('style')
  Object.assign(picture.style, { width: '100%', height: '100%' })
  jumper.append(picture)
  to.style.visibility = 'hidden'
  const top = Math.min(from.y, end.y) - 18
  jumper.animate(
    [
      place(from, 10),
      place(
        { x: (from.x + end.x) / 2 + 14, y: top, width: 24, height: 24 },
        12,
      ),
      place(end, 8),
    ],
    { duration: 340, easing: 'cubic-bezier(.4,0,.3,1)' },
  ).onfinish = () => {
    jumper.remove()
    to.style.visibility = ''
  }
}

/**
 * The first answer pours its colour over the panel that was looking for it.
 * `ghost` is that panel as it last stood, `at` the logo that found something.
 */
export function pour(
  block: HTMLElement,
  ghost: HTMLElement,
  at: { x: number; y: number },
  width: number,
  color: string,
): void {
  if (prefersReducedMotion()) return
  const cover = document.createElement('div')
  cover.className = 'search-pour'
  cover.style.width = `${width}px`
  const fill = document.createElement('i')
  fill.style.background = color
  cover.append(ghost, fill)
  block.append(cover)
  const circle = (r: number) => ({
    clipPath: `circle(${r}px at ${at.x}px ${at.y}px)`,
  })
  fill.animate([circle(0), circle(1100)], {
    duration: 380,
    easing: 'cubic-bezier(.5,0,.5,1)',
    fill: 'forwards',
  }).onfinish = () => cover.remove()
  const content = block.querySelector('.search-block-in')
  Array.from(content?.children ?? []).forEach((part, i) =>
    part.animate([{ transform: 'translateY(26px)', opacity: 0 }, {}], {
      duration: 320,
      delay: 230 + i * 40,
      easing: 'cubic-bezier(.2,1.2,.3,1)',
      fill: 'backwards',
    }),
  )
}
