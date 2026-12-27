// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useLayoutEffect, useRef } from 'react'

import type { SmallCopy } from '@/lib/small-picture'
import { whenNear } from '@/lib/near-view'
import { askSmallCopy, keptCopy, penFor } from '@/lib/small-picture'

/** Past this the eye does not see the difference and the memory does. */
const SHARPEST = 3

/**
 * A square picture in a list, for a source that only has originals. It is
 * fetched when it is about to be seen, and only a copy of the size on screen
 * is kept (`lib/small-picture.ts`). Decoration: whoever shows it says in words
 * what it is a picture of.
 */
export function SmallPicture({
  src,
  className,
  onError,
}: {
  src: string
  className?: string
  onError: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const failed = useRef(onError)
  useEffect(() => {
    failed.current = onError
  })

  // Before the first paint: a row that comes back has its picture already.
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const kept = keptCopy(src)
    if (kept) draw(canvas, kept)
    else canvas.width = canvas.height = 1

    let leave = () => {}
    const stop = whenNear(canvas, ({ width }) => {
      const sharp = Math.min(window.devicePixelRatio || 1, SHARPEST)
      const px = Math.max(1, Math.round(width * sharp))
      if (kept && kept.px >= px) return
      leave = askSmallCopy(src, px, (copy) => {
        if (copy) draw(canvas, copy)
        else failed.current()
      })
    })
    return () => {
      stop()
      leave()
    }
  }, [src])

  return <canvas aria-hidden className={className} ref={ref} />
}

function draw(canvas: HTMLCanvasElement, copy: SmallCopy): void {
  canvas.width = copy.px
  canvas.height = copy.px
  penFor(canvas)?.drawImage(copy.canvas, 0, 0)
}
