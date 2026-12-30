// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the library costs the page it is on. The row of logos is a slider: pull
// it and see how many kilobytes that many exchanges are, with the code for
// orders or without it. Every step was measured (`scripts/connector-facts.ts`),
// and none of them is a sum.
import { cx } from '@pairlens/design-system/classes'
import { ChipGroup, LogoTile } from '@pairlens/design-system'
import { useState } from 'react'
import { EXCHANGES, logoOf } from './exchanges'
import written from './facts.json'
import type { CSSProperties } from 'react'
import { track } from '@/scripts/analytics-events'

const { sizes } = written
type What = keyof typeof sizes
/** The whole width of the bar, so that both kinds are drawn to one scale. */
const FULL = sizes.orders[sizes.orders.length - 1]

const WHAT: ReadonlyArray<{ value: What; label: string }> = [
  { value: 'prices', label: 'Prices' },
  { value: 'orders', label: 'Prices and orders' },
]

/** Thousands of bytes, the way a browser counts a download. */
export const inKb = (bytes: number) => Math.round(bytes / 1000)

/** Two letters that run into each other in the largest type. */
export const Kb = () => <span className="conn-kb">KB</span>

export default function Weight() {
  const [count, setCount] = useState(1)
  const [what, setWhat] = useState<What>('prices')
  const upTo = sizes[what]
  const bytes = upTo[count - 1]
  return (
    <div className="conn-weight">
      <ChipGroup
        filled
        label="What your app does"
        options={WHAT}
        value={what}
        onValueChange={(next) => {
          setWhat(next)
          track('connector_weighed', { count, what: next })
        }}
      />
      <p className="conn-weight-says" aria-live="polite">
        <b>
          {inKb(bytes)} <Kb />
        </b>{' '}
        <span>
          {count === 1
            ? `for ${EXCHANGES[0].name}`
            : count === EXCHANGES.length
              ? 'for all of them'
              : `for these ${count}`}
        </span>
      </p>
      <div
        className="conn-pull"
        style={{ '--share': (count - 0.5) / EXCHANGES.length } as CSSProperties}
      >
        <div aria-hidden="true">
          {EXCHANGES.map(({ id }, index) => (
            <LogoTile
              key={id}
              src={logoOf(id)}
              alt=""
              size={64}
              className={cx(index >= count && 'conn-off')}
            />
          ))}
        </div>
        <input
          type="range"
          aria-label="How many exchanges you load"
          aria-valuetext={`${count} of ${EXCHANGES.length}, ${inKb(bytes)} KB`}
          min={1}
          max={EXCHANGES.length}
          value={count}
          onChange={({ currentTarget }) => setCount(+currentTarget.value)}
          // Once for every pull, not for every logo on the way.
          onPointerUp={() => track('connector_weighed', { count, what })}
        />
      </div>
      <div className="conn-scale" aria-hidden="true">
        {EXCHANGES.map(({ id, name }, index) => {
          const own = upTo[index] - (index ? upTo[index - 1] : 0)
          return (
            <i
              key={id}
              className={cx(index >= count && 'conn-off')}
              style={{ width: `${(own / FULL) * 100}%` }}
            >
              {index === 0 && <span>Core, {name}</span>}
            </i>
          )
        })}
      </div>
      <p className="conn-scale-end">
        {what === 'prices' ? (
          <>
            <code>okxPrices</code> leaves orders out.
          </>
        ) : (
          <>
            <code>okx</code> has everything.
          </>
        )}{' '}
        {inKb(upTo[upTo.length - 1])} KB with all {EXCHANGES.length}, minified
        and with brotli.
      </p>
    </div>
  )
}
