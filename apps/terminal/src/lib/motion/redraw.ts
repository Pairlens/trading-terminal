// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { prefersReducedMotion } from './reduced-motion'

/**
 * Draw the lines of an icon again and again while something is being read: a
 * fingerprint, a face. Call what it returns to stop; the lines stay whole.
 */
export function redrawWhileReading(icon: Element | null): () => void {
  if (!icon || prefersReducedMotion()) return () => undefined
  const runs = [...icon.querySelectorAll<SVGPathElement>('path')].map(
    (path) => {
      const length = Math.ceil(path.getTotalLength() + 1)
      return path.animate(
        [
          { strokeDasharray: length, strokeDashoffset: length },
          { strokeDasharray: length, strokeDashoffset: 0, offset: 0.55 },
          { strokeDasharray: length, strokeDashoffset: 0 },
        ],
        {
          duration: 1150,
          iterations: Infinity,
          easing: 'cubic-bezier(.4,0,.3,1)',
        },
      )
    },
  )
  return () => runs.forEach((run) => run.cancel())
}
