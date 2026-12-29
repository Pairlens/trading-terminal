// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { nextCompareHue } from '@/lib/drawing-look'

type Compared = { pairKey: string; market: string; color: string }

/**
 * What was cleared, back where it stood and in its colours. A pair that was
 * added since stays behind it, in another colour where the two would be one.
 */
export function bringBack<T extends Compared>(
  cleared: ReadonlyArray<T>,
  since: ReadonlyArray<T>,
): Array<T> {
  const lines = [...cleared]
  for (const line of since) {
    const known = lines.some(
      ({ pairKey, market }) =>
        pairKey === line.pairKey && market === line.market,
    )
    if (known) continue
    const taken = lines.map(({ color }) => color)
    lines.push(
      taken.includes(line.color)
        ? { ...line, color: nextCompareHue(taken) }
        : line,
    )
  }
  return lines
}
