// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the library costs the page it is on. The row of logos is a slider: pull
// it and see how many kilobytes that many exchanges are. Every step was
// measured (`scripts/connector-facts.ts`), and none of them is a sum.
import { cx } from '@pairlens/design-system/classes'
import { LogoTile } from '@pairlens/design-system'
import { useState } from 'react'
import { EXCHANGES, logoOf } from './exchanges'
import written from './facts.json'
import type { CSSProperties } from 'react'
import { track } from '@/scripts/analytics-events'

const { core, upTo } = written.sizes
const all = upTo[upTo.length - 1]

/** Thousands of bytes, the way a browser counts a download. */
export const inKb = (bytes: number) => Math.round(bytes / 1000)

/** Two letters that run into each other in the largest type. */
export const Kb = () => <span className="conn-kb">KB</span>

export default function Weight() {
  const [count, setCount] = useState(1)
  const bytes = upTo[count - 1]
  return (
    <div className="conn-weight">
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
          onPointerUp={() => track('connector_weighed', { count })}
        />
      </div>
      <div className="conn-scale" aria-hidden="true">
        <i style={{ width: `${(core / all) * 100}%` }}>
          <span>{inKb(core)} KB, shared by all</span>
        </i>
        {EXCHANGES.map(({ id }, index) => {
          const own = upTo[index] - (index ? upTo[index - 1] : core)
          return (
            <i
              key={id}
              className={cx(index >= count && 'conn-off')}
              style={{ width: `${(own / all) * 100}%` }}
            />
          )
        })}
      </div>
      <p className="conn-scale-end">
        {inKb(all)} KB with all {EXCHANGES.length}. Minified, as a server sends
        it with brotli.
      </p>
    </div>
  )
}
