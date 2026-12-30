// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The chart that `examples/chart.ts` makes, in the colours of the site. It
// opens on the candles of 30 December 2026 and goes on with the live ones.
import { cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { FILES } from './files'
import recorded from './candles.json'
import type { Chart, ChartBar } from '@pairlens/fast-financial-charts'
import { HOUSE, themeOf } from '@/components/charts/look'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'

const ID = 'BTC-USDT'
const HOUR_MS = 3_600_000

const RECORDED: Array<ChartBar> = recorded.map(
  ([hour, open, high, low, close, volume]) => ({
    ts: hour * HOUR_MS,
    open,
    high,
    low,
    close,
    volume,
  }),
)

const seriesOf = (bars: Array<ChartBar>) => [
  { id: ID, label: 'BTC/USDT', bars, pricePrecision: 0 },
]

export default function Candles() {
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(box, 0.15)
  const [playing, setPlaying] = useAutoplay()
  const [chart, setChart] = useState<Chart | null>(null)
  const [flat, setFlat] = useState(false)
  const [isLive, setIsLive] = useState(false)
  const running = playing && visible

  useEffect(() => {
    let made: Chart | undefined
    let over = false
    import('@pairlens/fast-financial-charts')
      .then(({ createChart }) => {
        if (over || !host.current) return
        const small = window.innerWidth < 861
        made = createChart(host.current, {
          series: seriesOf(RECORDED),
          timeframe: '1h',
          chartType: 'candles',
          indicators: [],
          theme: themeOf(HOUSE),
          performance: { indicatorWorker: false },
          interaction: {
            wheelZoom: false,
            dragPan: !small,
            keyboardShortcuts: false,
          },
          timeScale: { rightOffset: 2 },
          defaultViewport: { type: 'last-bars', bars: small ? 40 : 72 },
        })
        setChart(made)
      })
      .catch(() => setFlat(true))
    return () => {
      over = true
      made?.destroy()
    }
  }, [])

  useEffect(() => {
    if (!running || !chart) return
    let over = false
    let close = () => {}
    const start = async () => {
      const [{ createExchange }, okx] = await Promise.all([
        import('@pairlens/fast-exchange-connectors'),
        FILES.okx(),
      ])
      if (over) return
      const exchange = createExchange(okx)
      close = exchange.close
      const bars = new Map(RECORDED.map((bar) => [bar.ts, bar]))
      exchange.watchCandles(
        { base: 'BTC', quote: 'USDT' },
        '1h',
        ({ whole, candles }) => {
          if (whole) bars.clear()
          for (const candle of candles) bars.set(candle.ts, candle)
          chart.setSeries({ series: seriesOf([...bars.values()]) })
          setIsLive(true)
        },
      )
    }
    // Where OKX cannot be reached the recorded candles stay.
    start().catch(() => {})
    return () => {
      over = true
      close()
      setIsLive(false)
    }
  }, [running, chart])

  return (
    <div ref={box} className={cx('dark conn-prints', ground('panel'))}>
      <header>
        <p>{isLive ? 'Live from OKX' : 'OKX, 30 December 2026'}</p>
        {!flat && (
          <PauseToggle
            playing={playing}
            onChange={setPlaying}
            thing="the chart"
            size="small"
          />
        )}
      </header>
      <div className="conn-plot">
        <div
          ref={host}
          role="img"
          aria-label="Bitcoin at OKX, hour by hour, on the chart this code makes"
        />
        {flat && (
          <p>WebGL2 is off in this browser, and the chart is drawn with it.</p>
        )}
      </div>
    </div>
  )
}
