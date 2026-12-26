// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The end of "Before you trade". The eight ticks jump into the button, and
 * the button itself grows into the window you came for.
 *
 * `finish` is what closes the gate and lets that window open, and it runs
 * exactly once whatever happens to the animation around it.
 */
import { prefersReducedMotion } from './reduced-motion'
import { jumpTo } from './travel'
import { haptic } from '@/lib/haptics'

const GROW = 'cubic-bezier(0.6, 0, 0.15, 1)'
/** Longest wait for the next window before the card lets go by itself. */
const PATIENCE_MS = 900

type Box = { left: number; top: number; width: number; height: number }

const px = (box: Box) => ({
  left: `${box.left}px`,
  top: `${box.top}px`,
  width: `${box.width}px`,
  height: `${box.height}px`,
})

/** The last yes: the others answer it, a ripple out from where you pressed. */
export function ripple(tiles: ReadonlyArray<Element>, from: Element): void {
  if (prefersReducedMotion()) return
  const o = from.getBoundingClientRect()
  haptic('success')
  for (const tile of tiles) {
    const r = tile.getBoundingClientRect()
    const away = Math.hypot(
      r.x + r.width / 2 - o.x - o.width / 2,
      r.y + r.height / 2 - o.y - o.height / 2,
    )
    const delay = 90 + away * 0.55
    const lean = r.x < o.x ? -0.9 : 0.9
    tile.animate(
      [
        { transform: 'none' },
        {
          transform: `translateY(-13px) rotate(${lean}deg) scale(1.01)`,
          offset: 0.35,
        },
        { transform: 'translateY(3px) scale(1.004, 0.98)', offset: 0.68 },
        { transform: 'none' },
      ],
      { duration: 480, delay, easing: 'ease-out' },
    )
    tile
      .querySelector('[data-tick]')
      ?.animate(
        [
          { transform: 'none' },
          { transform: 'rotate(180deg) scale(1.35)', offset: 0.45 },
          { transform: 'rotate(360deg)' },
        ],
        { duration: 520, delay, easing: 'cubic-bezier(0.3, 1.2, 0.5, 1)' },
      )
  }
}

/** The window that opened after ours closed. */
async function nextWindow(): Promise<HTMLElement | null> {
  const until = performance.now() + PATIENCE_MS
  while (performance.now() < until) {
    const found = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="dialog-content"]:not([data-closed])',
      ),
    ].find((el) => !el.classList.contains('gate'))
    if (found) return found
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return null
}

export async function openGate(
  gate: HTMLElement | null,
  button: HTMLElement | null,
  /** A window comes next. Without one the page only steps back. */
  leadsOn: boolean,
  finish: () => void,
): Promise<void> {
  if (!gate || !button || prefersReducedMotion()) return finish()

  let done = false
  const once = () => {
    if (done) return
    done = true
    finish()
  }
  const extra: Array<HTMLElement> = []
  try {
    const tiles = [...gate.querySelectorAll('[data-ack]')]
    const marks = [...button.querySelectorAll('[data-land]')]
    const list = gate.querySelector('[data-acks]')?.getBoundingClientRect()
    button.style.animation = 'none'
    haptic('impact')
    await Promise.all(
      tiles.map(async (tile, i) => {
        const tick = tile.querySelector<HTMLElement>('[data-tick]')
        const at = tick?.getBoundingClientRect()
        const seen = at && list && at.bottom > list.top && at.top < list.bottom
        const flight = seen
          ? jumpTo(tick, marks[i], {
              ms: 330,
              delay: i * 28,
              lift: 70,
              spin: i % 2 ? 90 : -90,
              stay: 0,
            })
          : new Promise((resolve) => setTimeout(resolve, 330 + i * 28))
        if (seen) tick!.style.visibility = 'hidden'
        tile.animate(
          [
            { scale: '1', opacity: 1 },
            { scale: '0.965', opacity: 0.45 },
          ],
          {
            duration: 200,
            delay: i * 28,
            easing: 'ease-out',
            fill: 'forwards',
          },
        )
        await flight
        button.animate(
          [
            { scale: '1' },
            { scale: '1.035 1.09', offset: 0.4 },
            { scale: '1' },
          ],
          { duration: 170, easing: 'ease-out' },
        )
      }),
    )

    if (!leadsOn) {
      await gate.animate(
        [
          { opacity: 1, scale: '1' },
          { opacity: 0, scale: '0.95' },
        ],
        { duration: 170, delay: 60, easing: 'ease-in', fill: 'forwards' },
      ).finished
      return
    }

    const from = button.getBoundingClientRect()
    const phone = window.innerWidth < 768
    const width = phone ? window.innerWidth : Math.min(860, innerWidth - 32)
    const height = phone ? innerHeight - 12 : Math.min(620, innerHeight - 32)
    const guess: Box = {
      left: (innerWidth - width) / 2,
      top: phone ? 12 : (innerHeight - height) / 2,
      width,
      height,
    }

    const dim = document.createElement('div')
    dim.className = 'bg-background/75 fixed inset-0'
    dim.style.zIndex = '49'
    const card = document.createElement('div')
    card.className = 'fixed'
    Object.assign(card.style, {
      ...px(guess),
      zIndex: '79',
      borderRadius: '24px',
      background: 'var(--float)',
    })
    const add = (node: HTMLElement) => {
      node.setAttribute('aria-hidden', 'true')
      extra.push(node)
      document.body.append(node)
    }
    add(card)

    const whole = gate.getBoundingClientRect()
    void card.animate([{ backgroundColor: 'var(--ink)' }, {}], {
      duration: 300,
      delay: 160,
      fill: 'backwards',
    })
    // The old page closes in on the same place, so nothing is see-through.
    void gate.animate(
      [
        { clipPath: 'inset(0px round 24px)' },
        {
          clipPath: `inset(${Math.max(0, guess.top - whole.top + 6)}px ${Math.max(0, whole.right - guess.left - guess.width + 6)}px ${Math.max(0, whole.bottom - guess.top - guess.height + 6)}px ${Math.max(0, guess.left - whole.left + 6)}px round 24px)`,
        },
      ],
      { duration: 430, easing: GROW, fill: 'forwards' },
    )
    await card.animate(
      [
        { ...px(from), borderRadius: getComputedStyle(button).borderRadius },
        {
          ...px({
            left: guess.left - 5,
            top: guess.top - 5,
            width: guess.width + 10,
            height: guess.height + 10,
          }),
          offset: 0.82,
        },
        { ...px(guess), borderRadius: '24px' },
      ],
      { duration: 520, easing: GROW },
    ).finished

    // The gate takes its own dimmed page with it, before the next brings one.
    add(dim)
    once()
    const next = await nextWindow()
    if (next) {
      const overlay = document.querySelectorAll('[data-slot="dialog-overlay"]')
      for (const el of [next, ...overlay]) {
        for (const animation of el.getAnimations()) animation.finish()
      }
      const to = next.getBoundingClientRect()
      dim.remove()
      card.style.pointerEvents = 'none'
      await card.animate([px(guess), px(to)], {
        duration: 160,
        easing: 'cubic-bezier(0.3, 0, 0.1, 1)',
        fill: 'forwards',
      }).finished
    }
    await Promise.all(
      extra.map(
        (node) =>
          node.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 180,
            easing: 'ease-out',
            fill: 'forwards',
          }).finished,
      ),
    )
  } catch {
    // An animation cancelled on the way must not hold up what it leads to.
  } finally {
    once()
    for (const node of extra) node.remove()
  }
}
