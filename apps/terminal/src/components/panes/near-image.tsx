// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps } from 'react'

/**
 * A picture in a list, fetched when it is about to be seen.
 *
 * `loading="lazy"` is not that. Chromium starts such a picture when it is
 * within some 1250 pixels of the window, which on a board is every row of every
 * panel. News and event pictures are the publisher's originals, a megabyte
 * or three for a thumbnail, and a start used to fetch thirty of them behind the
 * back of the prices it was waiting for.
 */
const MARGIN = '200px'

/** Something to measure until then: without a source an `<img>` has no box. */
const NOTHING =
  'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

const waiting = new Map<Element, () => void>()
let observer: IntersectionObserver | null = null

function whenNear(element: Element, then: () => void): () => void {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const arrived = waiting.get(entry.target)
        leave(entry.target)
        arrived?.()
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

/** Pictures that were shown before are drawn at once: the browser has them. */
const shown = new Set<string>()

export function NearImage({
  src,
  onLoad,
  ...props
}: Omit<ComponentProps<'img'>, 'src' | 'loading' | 'ref'> & { src: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const [near, setNear] = useState(() => shown.has(src))

  useEffect(() => {
    if (near || !ref.current) return
    return whenNear(ref.current, () => setNear(true))
  }, [near])

  return (
    <img
      {...props}
      ref={ref}
      src={near ? src : NOTHING}
      onLoad={(event) => {
        if (!near) return
        shown.add(src)
        onLoad?.(event)
      }}
    />
  )
}
