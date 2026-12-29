// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One list, drawn as the first coins on it. Pointing at it makes room for the
 * coin in hand, and a press lets it in: the coin lands, and the colour of its
 * class pours out of it over the row.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RefLogo } from './ref-logo'
import { StarMark } from './watch-star'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { Watchlist } from '@pairlens/persistence'
import type { CSSProperties, ReactNode, RefObject } from 'react'

import { assetClassVisual } from '@/lib/asset-class/visuals'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { jumpTo, liftOff } from '@/lib/motion/travel'

/** Coins side by side. One more is drawn, which leaves when another comes. */
const SEATS = 3
const FLIGHT_MS = 380

const seatAt = (seat: number) => ({ '--seat': seat }) as CSSProperties

/** Where the coins sit. An empty list is an empty bench. */
export function Seats({ children }: { children?: ReactNode }) {
  return Array.from({ length: SEATS }, (_, seat) => (
    <span key={seat} className="watch-seat" style={seatAt(seat)}>
      {seat === 0 ? children : null}
    </span>
  ))
}

export function ListRow({
  list,
  others,
  on,
  made,
  coin,
  from,
  onPress,
}: {
  list: Watchlist
  /** Everything on it but the coin in hand. */
  others: ReadonlyArray<InstrumentRef>
  on: boolean
  /** Made a moment ago, for this coin. */
  made: boolean
  coin: InstrumentRef
  /** Where the coin comes from. */
  from: RefObject<HTMLElement | null>
  onPress: () => void
}) {
  const rowRef = useRef<HTMLButtonElement>(null)
  const seatRef = useRef<HTMLSpanElement>(null)
  const was = useRef(on && !made)
  const [landed, setLanded] = useState(was.current)
  // Pressed, and the pointer is still there: what it points at is done, not
  // about to happen.
  const [still, setStill] = useState(false)

  useLayoutEffect(() => {
    if (was.current === on) return
    was.current = on
    if (!on) {
      dropOut(seatRef.current)
      setLanded(false)
      return
    }
    rowRef.current?.scrollIntoView({ block: 'nearest' })
    void jumpTo(from.current, seatRef.current, {
      ms: FLIGHT_MS,
      lift: 26,
      stay: 0,
    }).then(() => {
      // Taken off again while it was in the air.
      if (was.current) setLanded(true)
    })
  }, [on, from])

  // The one that was typed a moment ago has the keyboard next.
  useEffect(() => {
    if (made) rowRef.current?.focus({ preventScroll: true })
  }, [made])

  return (
    <button
      ref={rowRef}
      type="button"
      role="checkbox"
      aria-checked={on}
      data-watch-stop
      data-list={list.id}
      data-on={on || undefined}
      data-landed={(on && landed) || undefined}
      data-still={still || undefined}
      className="watch-row"
      style={
        {
          '--class': `var(--${assetClassVisual(coin.cls).hue})`,
        } as CSSProperties
      }
      onClick={() => {
        setStill(true)
        onPress()
      }}
      onPointerLeave={() => setStill(false)}
      onBlur={() => setStill(false)}
    >
      <span aria-hidden className="watch-pour" />
      <span aria-hidden className="watch-coins">
        <Seats />
        {others.slice(0, SEATS).map((other, seat) => (
          <span
            key={`${other.market ?? ''}:${other.id}`}
            className="watch-other"
            style={seatAt(seat)}
          >
            <RefLogo of={other} />
          </span>
        ))}
        <span ref={seatRef} className="watch-coin">
          <RefLogo of={coin} />
        </span>
      </span>
      <span className="min-w-0 flex-1 truncate">{list.name}</span>
      <span className="watch-count">{list.symbols.length}</span>
      <StarMark on={on} />
    </button>
  )
}

/** Let go of: it falls past the row and is gone. */
function dropOut(seat: HTMLElement | null): void {
  const coin = seat?.firstElementChild
  if (!coin || prefersReducedMotion()) return
  const { node } = liftOff(coin)
  node
    .animate(
      [
        { transform: 'none', opacity: 1, easing: 'ease-out' },
        {
          transform: 'translate(-3px, -9px) rotate(-14deg)',
          opacity: 1,
          offset: 0.28,
          easing: 'cubic-bezier(.5, 0, .9, .6)',
        },
        { transform: 'translate(-10px, 58px) rotate(-70deg)', opacity: 0 },
      ],
      { duration: 460, fill: 'both' },
    )
    .finished.catch(() => undefined)
    .finally(() => node.remove())
}
