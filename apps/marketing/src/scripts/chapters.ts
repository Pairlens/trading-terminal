// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The landing's five chapters (components/marketing/Chapters.astro):
//  1. Jumps. Both chapter lists scroll to their section, move keyboard focus
//     there and keep the address bar in step.
//  2. The chapter bar. It takes over once the list in the intro has scrolled
//     away, marks the chapter being read, and leaves with the last one.
//  3. The two extra clips, which fold into rows on a phone.
// Re-armed on every Astro view-transition navigation.

import { track } from '@/scripts/analytics-events'
import { CLIP_PLAY_EVENT } from '@/scripts/clips'

/** A chapter is "current" once its top passes this share of the viewport. */
const READING_LINE = 0.45

/** How long it has to stay current to count as viewed. A jump from the first
 *  chapter to the last scrolls through the three between them. */
const VIEWED_AFTER_MS = 1000

let controller: AbortController | undefined

function wire(root: HTMLElement, signal: AbortSignal) {
  const sections = Array.from(
    root.querySelectorAll<HTMLElement>('[data-chapter]'),
  )
  const intro = root.querySelector<HTMLElement>('[data-chapter-intro]')
  const bar = root.querySelector<HTMLElement>('[data-chapter-bar]')
  if (sections.length === 0 || !intro || !bar) return

  const links = Array.from(
    bar.querySelectorAll<HTMLAnchorElement>('[data-chapter-link]'),
  )
  const viewed = new Set<string>()
  let reading: string | undefined
  let dwell = 0
  let raf = 0

  const paint = () => {
    raf = 0
    const vh = window.innerHeight
    let current: string | undefined
    for (const section of sections) {
      if (section.getBoundingClientRect().top < vh * READING_LINE) {
        current = section.dataset.chapter
      }
    }

    const inside = root.getBoundingClientRect().bottom > vh
    bar.classList.toggle(
      'is-shown',
      inside && intro.getBoundingClientRect().bottom < 0,
    )
    for (const link of links) {
      if (link.dataset.chapterLink === current) {
        link.setAttribute('aria-current', 'true')
      } else {
        link.removeAttribute('aria-current')
      }
    }

    // Only inside the block: someone who lands further down the page has
    // every chapter above the line without having seen one of them.
    const next = inside ? current : undefined
    if (next === reading) return
    reading = next
    clearTimeout(dwell)
    if (!next || viewed.has(next)) return
    dwell = window.setTimeout(() => {
      viewed.add(next)
      track('chapter_viewed', { chapter: next })
    }, VIEWED_AFTER_MS)
  }
  const queue = () => {
    if (!raf) raf = requestAnimationFrame(paint)
  }
  window.addEventListener('scroll', queue, { passive: true, signal })
  window.addEventListener('resize', queue, { passive: true, signal })
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf)
    clearTimeout(dwell)
  })
  paint()

  root.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return

      const link = event.target.closest<HTMLAnchorElement>(
        '[data-chapter-link]',
      )
      const section =
        link && sections.find((s) => s.id === link.dataset.chapterLink)
      if (section) {
        // Leave "open in a new tab" and friends to the browser.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return
        }
        event.preventDefault()
        const still = window.matchMedia('(prefers-reduced-motion: reduce)')
        section.focus({ preventScroll: true })
        section.scrollIntoView({
          behavior: still.matches ? 'auto' : 'smooth',
          block: 'start',
        })
        // Keep the router's own history state: Astro reads it on back.
        history.replaceState(history.state, '', `#${section.id}`)
        return
      }

      const toggle = event.target.closest<HTMLButtonElement>(
        '[data-extra-toggle]',
      )
      if (toggle) toggleExtra(root, toggle)
    },
    { signal },
  )
}

/** One row open at a time, without the tapped row moving under the thumb when
 *  the one above it folds. */
function toggleExtra(root: HTMLElement, toggle: HTMLButtonElement) {
  const extra = toggle.closest<HTMLElement>('[data-extra]')
  if (!extra) return
  const open = toggle.getAttribute('aria-expanded') !== 'true'
  const before = toggle.getBoundingClientRect().top

  for (const other of root.querySelectorAll<HTMLElement>('[data-extra]')) {
    const on = open && other === extra
    other.classList.toggle('is-open', on)
    other
      .querySelector('[data-extra-toggle]')
      ?.setAttribute('aria-expanded', String(on))
  }

  window.scrollBy({
    top: toggle.getBoundingClientRect().top - before,
    behavior: 'instant',
  })
  if (!open) return
  // Inside the tap, so it counts as a gesture where autoplay is refused.
  extra
    .querySelector('[data-clip]')
    ?.dispatchEvent(new CustomEvent(CLIP_PLAY_EVENT))
  track('clip_opened', { clip: extra.dataset.extra ?? 'unknown' })
}

function release() {
  controller?.abort()
  controller = undefined
}

function arm() {
  if (controller) return
  const root = document.querySelector<HTMLElement>('[data-chapters]')
  if (!root) return
  controller = new AbortController()
  wire(root, controller.signal)
}

arm()
document.addEventListener('astro:page-load', arm)
document.addEventListener('astro:before-swap', release)
