// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The same market in three very different looks, to show that the library has
// none of its own.
import { Button } from '@pairlens/design-system'
import { useState } from 'react'
import { LiveChart } from './LiveChart'
import { OUTFITS, baselineOf } from './look'
import { history, makeBars, setRunning, useRunning } from './market'
import type { Outfit } from './look'
import { PauseToggle } from '@/components/PauseToggle'
import { track } from '@/scripts/analytics-events'

const BARS = 44

const average = () =>
  history()
    .slice(-BARS)
    .reduce((sum, bar) => sum + bar.close, 0) / BARS

/** The same market as one line, for a browser without WebGL2. */
function FlatLine() {
  const closes = makeBars(BARS).map((bar) => bar.close)
  const low = Math.min(...closes)
  const high = Math.max(...closes)
  const points = closes.map((close, i) => {
    const x = (i * 100) / (BARS - 1)
    const y = 92 - ((close - low) / (high - low)) * 80
    return `${x.toFixed(1)} ${y.toFixed(1)}`
  })
  return (
    <svg
      className="charts-flat"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={`M${points.join('L')}`} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function Card({ outfit }: { outfit: Outfit }) {
  return (
    <article
      className="charts-outfit"
      style={{
        background: outfit.ground,
        color: outfit.text,
        borderRadius: outfit.corners,
        fontFamily: outfit.font,
      }}
    >
      <h3 style={{ fontWeight: outfit.weight }}>{outfit.name}</h3>
      <p>Drawn with {outfit.drawn}</p>
      <div className="charts-plot">
        <LiveChart
          key={outfit.name}
          label={`The same market drawn with ${outfit.drawn}`}
          look={outfit}
          options={{
            chartType: outfit.type,
            defaultViewport: { type: 'last-bars', bars: BARS },
            baselineConfig: baselineOf(outfit, average()),
          }}
        >
          <FlatLine />
        </LiveChart>
      </div>
    </article>
  )
}

export default function Outfits() {
  const [first, setFirst] = useState(0)
  const running = useRunning()
  const three = [0, 1, 2].map((i) => OUTFITS[(first + i) % OUTFITS.length])
  return (
    <>
      <div className="charts-outfits-head">
        <p>
          The library draws the chart and ships no CSS at all. The frame, the
          buttons and every colour are yours. These three show the same market.
        </p>
        <div className="pds-row">
          <Button
            variant="second"
            onClick={() => {
              // Two or three further on, so no card keeps what it wears.
              const next = (first + (first % 2 ? 2 : 3)) % OUTFITS.length
              setFirst(next)
              track('chart_skin_changed', {
                control: 'look',
                value: OUTFITS[next].name,
              })
            }}
          >
            Dress them again
          </Button>
          <PauseToggle
            playing={running}
            onChange={setRunning}
            thing="the market"
          />
        </div>
      </div>
      <div className="charts-outfits">
        {three.map((outfit, i) => (
          <Card key={i} outfit={outfit} />
        ))}
      </div>
    </>
  )
}
