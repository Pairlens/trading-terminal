// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/**
 * The mark of the site that was pressed goes up into its tab, so it is clear
 * where the page went and what the tab is.
 */
export function flyIntoTab(logo: Element, paneId: string) {
  if (prefersReducedMotion()) return
  const from = logo.getBoundingClientRect()
  const run = () => {
    const to = document.querySelector(
      `[data-name="${CSS.escape(paneId)}"] [data-tab-icon]`,
    )
    if (!(to instanceof HTMLElement)) return
    const there = to.getBoundingClientRect()
    if (there.width === 0) return
    // A copy, over everything: the row it lands in cuts off what sticks out.
    const copy = to.cloneNode(true) as HTMLElement
    copy.style.cssText = `position:fixed;z-index:80;pointer-events:none;margin:0;transform-origin:0 0;left:${there.left}px;top:${there.top}px;width:${there.width}px;height:${there.height}px`
    document.body.append(copy)
    to.style.visibility = 'hidden'
    copy
      .animate(
        [
          {
            transform: `translate(${from.left - there.left}px,${from.top - there.top}px) scale(${from.width / there.width})`,
          },
          { transform: 'none' },
        ],
        { duration: 380, easing: 'cubic-bezier(.24,1.16,.36,1)' },
      )
      .finished.catch(() => {})
      .finally(() => {
        copy.remove()
        to.style.visibility = ''
      })
  }
  // The tab says its new name after the next paint.
  requestAnimationFrame(() => requestAnimationFrame(run))
}
