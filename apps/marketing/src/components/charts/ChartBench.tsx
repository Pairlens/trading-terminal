// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The library, running: pick a tool and draw on it, change the type, switch the
// indicators, stop the market.
import {
  Button,
  Chip,
  ChipGroup,
  PauseIcon,
  PlayIcon,
} from '@pairlens/design-system'
import { cx, ground } from '@pairlens/design-system/classes'
import { useRef, useState } from 'react'
import { LiveChart, isSmall } from './LiveChart'
import { StillChart } from './StillChart'
import {
  CLEAR,
  DRAWN_IN,
  INDICATORS,
  TIMELESS,
  TOOLS,
  TYPES,
  UNDO,
  firstDrawings,
  indicator,
} from './bench'
import { HOUSE, baselineOf } from './look'
import { MIDDLE, history, setRunning, useLastBar, useRunning } from './market'
import type {
  ChartEngine,
  ChartType,
  DrawingObject,
} from '@pairlens/fast-financial-charts'
import type { IndicatorKey } from './bench'
import { track } from '@/scripts/analytics-events'

function Price() {
  const { open, close } = useLastBar()
  return (
    <strong className={close >= open ? 'charts-up' : 'charts-down'}>
      ${Math.round(close).toLocaleString('en-US')}
    </strong>
  )
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 19 19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}

const played = (control: string, value: string) =>
  track('chart_skin_changed', { control, value })

export default function ChartBench() {
  const chart = useRef<ChartEngine | null>(null)
  const [tool, setTool] = useState(0)
  const [type, setType] = useState<ChartType>('candles')
  const [on, setOn] = useState<ReadonlyArray<IndicatorKey>>(['ema', 'volume'])
  const running = useRunning()
  /** The drawings, while a type that leaves time out is on the chart. */
  const kept = useRef<Array<DrawingObject> | null>(null)
  const timeless = type in TIMELESS

  const pickTool = (at: number) => {
    if (timeless) return
    setTool(at)
    chart.current?.setActiveTool(at ? TOOLS[at].id : null)
    played('tool', TOOLS[at].id)
  }

  // Renko, line break, kagi and point and figure have no time axis, so the
  // drawings and the indicators step aside for them and come back after.
  const pickType = (next: ChartType) => {
    setType(next)
    setTool(0)
    played('type', next)
    const engine = chart.current
    if (!engine) return
    const bars = TIMELESS[next]
    if (bars && !kept.current) {
      kept.current = engine.getSnapshot().drawings
      engine.setDrawings([])
      engine.setIndicators([])
    }
    engine.setActiveTool(null)
    engine.updateProps({ chartType: next })
    if (!bars && kept.current) {
      engine.setDrawings(kept.current)
      engine.setIndicators(on.map(indicator))
      kept.current = null
    } else if (!bars) return
    engine.executeCommand({
      type: 'scrollToLatest',
      payload: { bars: bars ?? (isSmall() ? 48 : 110) },
    })
  }

  const flip = (key: IndicatorKey) => {
    const next = INDICATORS.map((one) => one.key).filter(
      (one) => on.includes(one) !== (one === key),
    )
    setOn(next)
    if (!kept.current) chart.current?.setIndicators(next.map(indicator))
    played('indicator', key)
  }

  const clear = () => {
    chart.current?.executeCommand({ type: 'clearDrawings' })
    setTool(0)
  }

  return (
    <div className={cx('charts-bench', ground('panel'))}>
      <div className="charts-bench-top">
        <p className="charts-price">
          <Price />
          <span>BTC-USD, a made-up market</span>
        </p>
        <div className="pds-chips">
          {INDICATORS.map(({ key, name, hue }) => (
            <Chip
              key={key}
              filled
              hue={hue}
              chosen={on.includes(key)}
              onClick={() => flip(key)}
            >
              {name}
            </Chip>
          ))}
          <Button
            variant="second"
            size="small"
            onClick={() => {
              setRunning(!running)
              played('market', running ? 'paused' : 'started')
            }}
          >
            {running ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
            {running ? 'Pause the market' : 'Start the market'}
          </Button>
        </div>
      </div>

      <div className="charts-bench-body">
        <div className="charts-rail" role="group" aria-label="Drawing tools">
          {TOOLS.map(({ id, name, icon }, at) => (
            <button
              key={id}
              type="button"
              title={name}
              aria-label={name}
              aria-pressed={at === tool}
              disabled={timeless}
              onClick={() => pickTool(at)}
            >
              <Icon path={icon} />
            </button>
          ))}
          <button
            type="button"
            title="Undo"
            aria-label="Undo"
            disabled={timeless}
            onClick={() => chart.current?.executeCommand({ type: 'undo' })}
          >
            <Icon path={UNDO} />
          </button>
          <button
            type="button"
            title="Clear the drawings"
            aria-label="Clear the drawings"
            disabled={timeless}
            onClick={clear}
          >
            <Icon path={CLEAR} />
          </button>
        </div>
        <div
          className="charts-plot charts-plot-main"
          style={{ touchAction: tool ? 'none' : undefined }}
        >
          <LiveChart
            label="A live candlestick chart drawn by the library, with a trend line, a level and a Fibonacci drawing on it"
            look={HOUSE}
            options={{
              indicators: on.map(indicator),
              controlled: { indicators: true },
              drawings: firstDrawings(history()),
              drawingStyleDefaults: DRAWN_IN,
              baselineConfig: baselineOf(HOUSE, MIDDLE),
              onActiveToolChange: (active) => {
                if (!active) setTool(0)
              },
            }}
            onReady={(engine) => {
              chart.current = engine
              return () => (chart.current = null)
            }}
          >
            <StillChart />
          </LiveChart>
        </div>
      </div>

      <p className="charts-hint" aria-live="polite">
        {timeless ? (
          <>
            <strong>{TYPES.find(({ value }) => value === type)?.label}.</strong>{' '}
            This one ignores time and only moves when the price does. Your
            drawings come back with the other types.
          </>
        ) : tool ? (
          <>
            <strong>{TOOLS[tool].name}.</strong> {TOOLS[tool].hint}
          </>
        ) : (
          <>
            <strong>Draw on it.</strong> Pick a tool, then drag on the chart.
            Drag a drawing to move it.
          </>
        )}
      </p>
      <ChipGroup
        filled
        label="Chart type"
        className="charts-types"
        options={TYPES.map((one) => ({ ...one, hue: 'green' }))}
        value={type}
        onValueChange={pickType}
      />
    </div>
  )
}
