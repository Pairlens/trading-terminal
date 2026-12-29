// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { CSSProperties } from 'react'

/**
 * The words on a tile that is a fifth of a phone wide. Russian for
 * "horizontal" has fourteen letters, so a long word is written smaller instead
 * of losing its end. The tile is the container it is measured against.
 */
export function FitWord({ children }: { children: string }) {
  const letters = Math.max(...children.split(/\s/).map(({ length }) => length))
  return (
    <span
      className="pl-fit-word"
      style={{ '--letters': letters } as CSSProperties}
    >
      {children}
    </span>
  )
}
