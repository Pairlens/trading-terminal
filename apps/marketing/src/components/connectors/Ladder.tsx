// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// An order book, buyers on the left and sellers on the right. The bars say how
// much waits up to that price, and only grow and shrink: nothing here is laid
// out again while prices move.
import { cx } from '@pairlens/design-system/classes'
import type { Level } from '@pairlens/fast-exchange-connectors'
import type { CSSProperties } from 'react'

/** As many decimals as the prices of a coin or of a question need. */
export const priceText = (price: number) =>
  price.toLocaleString('en-US', {
    minimumFractionDigits: price < 1 ? 3 : price < 100 ? 2 : 1,
    maximumFractionDigits: price < 1 ? 3 : 2,
  })

const sizeText = (size: number) =>
  size.toLocaleString('en-US', {
    minimumFractionDigits: size < 100 ? 5 : 0,
    maximumFractionDigits: size < 100 ? 5 : 0,
  })

/** What waits at each price and at every better one. */
const depths = (levels: ReadonlyArray<Level>) => {
  let sum = 0
  return levels.map(([, size]) => (sum += size))
}

export function Ladder({
  bids,
  asks,
  rows,
  className,
}: {
  bids: ReadonlyArray<Level>
  asks: ReadonlyArray<Level>
  rows: number
  className?: string
}) {
  const sides = [
    { name: 'bids', levels: bids.slice(0, rows) },
    { name: 'asks', levels: asks.slice(0, rows) },
  ].map((side) => ({ ...side, depths: depths(side.levels) }))
  const most = Math.max(...sides.flatMap((side) => side.depths), 1e-9)
  return (
    <div className={cx('conn-ladder', className)}>
      {sides.map(({ name, levels, depths: sums }) => (
        <ol key={name} className={`conn-${name}`}>
          {Array.from({ length: rows }, (_, row) => {
            const level = levels[row] as Level | undefined
            const share = level ? sums[row] / most : 0
            return (
              <li key={row}>
                <i style={{ '--share': share.toFixed(3) } as CSSProperties} />
                <b>{level && priceText(level[0])}</b>
                <span>{level && sizeText(level[1])}</span>
              </li>
            )
          })}
        </ol>
      ))}
    </div>
  )
}
