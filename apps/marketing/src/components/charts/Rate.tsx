// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// How many ticks a second the library takes. The first number is what this very
// button gave us on an Apple M4 Pro; pressing it runs the same test on the device
// that reads the page.
import { Bubble, Button } from '@pairlens/design-system'
import { cx, type } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { draw } from './LiveChart'
import { Scale } from './Scale'
import { HOUSE, themeOf } from './look'
import { SERIES, makeBars } from './market'
import type { TickUpdate } from '@pairlens/fast-financial-charts'
import { track } from '@/scripts/analytics-events'

const OURS = 2_300_000
const NOTES = {
  ours: 'That is our own test, on an Apple M4 Pro. Press the button and this page sends ticks to a real chart for a moment and counts what your device does.',
  counting: 'Counting on this device.',
  theirs: `That is this device, just now. Our own test, on an Apple M4 Pro, gave ${OURS.toLocaleString('en-US')}.`,
  impossible:
    'That is our own test, on an Apple M4 Pro. It cannot be measured here, because WebGL2 is off in this browser.',
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Sends ticks to a real chart out of sight, in slices short enough to keep the
 * page alive, for six tenths of a second. */
async function measure(report: (rate: number) => void): Promise<void> {
  const host = document.createElement('div')
  host.style.cssText =
    'position:fixed;left:-2000px;top:0;width:900px;height:420px'
  document.body.append(host)
  const bars = makeBars(150)
  const { ts, close } = bars[bars.length - 1]
  try {
    const chart = await draw(host, {
      series: [{ id: SERIES, bars }],
      timeframe: '1m',
      theme: themeOf(HOUSE),
      performance: { indicatorWorker: false, maxFps: 60 },
    })
    try {
      await wait(250)
      const tick: TickUpdate = { seriesId: SERIES, ts, price: 0, volume: 0.01 }
      let sent = 0
      let spent = 0
      while (spent < 600) {
        const start = performance.now()
        while (performance.now() - start < 60) {
          for (let i = 0; i < 100; i++, sent++) {
            tick.price = close + (sent % 40) - 20
            chart.engine.applyTick(tick)
          }
        }
        spent += performance.now() - start
        report(Math.round(sent / spent) * 1000)
        await wait(40)
      }
    } finally {
      chart.dispose()
    }
  } finally {
    host.remove()
  }
}

export default function Rate() {
  const [rate, setRate] = useState(OURS)
  const [stage, setStage] = useState<keyof typeof NOTES>('ours')
  const [race, setRace] = useState(0)
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => void (here.current = false)
  }, [])

  const run = async () => {
    if (stage === 'counting') return
    setStage('counting')
    track('chart_skin_changed', { control: 'speed', value: 'measured' })
    try {
      await measure((now) => here.current && setRate(now))
      if (!here.current) return
      setStage('theirs')
      setRace((before) => before + 1)
    } catch {
      if (!here.current) return
      setRate(OURS)
      setStage('impossible')
    }
  }

  return (
    <>
      <h2 id="fast" className={type.heading}>
        <Bubble>Is it fast?</Bubble>
        <span className={cx(type.answer, 'charts-rate')}>
          {rate.toLocaleString('en-US')} <span>ticks a second</span>
        </span>
      </h2>
      <div className="charts-rate-foot">
        <p aria-live="polite">{NOTES[stage]}</p>
        <Button onClick={run} aria-disabled={stage === 'counting'}>
          {stage === 'counting'
            ? 'Counting'
            : stage === 'theirs'
              ? 'Measure again'
              : 'Measure it here'}
        </Button>
      </div>
      <Scale rate={rate} race={race} />
    </>
  )
}
