// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Says once when an element is about to be seen, and how big it is there. */
const MARGIN = '200px'

const waiting = new Map<Element, (box: DOMRectReadOnly) => void>()
let observer: IntersectionObserver | null = null

export function whenNear(
  element: Element,
  then: (box: DOMRectReadOnly) => void,
): () => void {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const arrived = waiting.get(entry.target)
        leave(entry.target)
        arrived?.(entry.boundingClientRect)
      }
    },
    // `rootMargin` only reaches past the window. The lists here scroll inside
    // their panel, and `scrollMargin` is the same thing for those. A browser
    // that does not know it yet starts the picture at the panel's edge.
    { rootMargin: MARGIN, scrollMargin: MARGIN },
  )
  waiting.set(element, then)
  observer.observe(element)
  return () => leave(element)
}

function leave(element: Element): void {
  waiting.delete(element)
  observer?.unobserve(element)
}
