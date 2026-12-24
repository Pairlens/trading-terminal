// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Code on the left, and the chart that code makes on the right.
import { ChipGroup, CodeBlock } from '@pairlens/design-system'
import { cx, ground } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { LiveChart } from './LiveChart'
import { ScriptCode } from './ScriptCode'
import { StillChart } from './StillChart'
import { EXAMPLES } from './examples'
import { COLOR, HOUSE } from './look'
import { MINUTE, SERIES, last } from './market'
import { instanceOf } from './play/indicators'
import type { ChartEngine } from '@pairlens/fast-financial-charts'
import type { Runs, Way } from './examples'
import { track } from '@/scripts/analytics-events'

const BURST = 300

/** Three hundred ticks, ten at a time. */
function burst(engine: ChartEngine): () => void {
  let { ts, close } = last()
  let sent = 0
  const timer = setInterval(() => {
    for (let i = 0; i < 10; i++, sent++) {
      ts += MINUTE / 12
      close += (Math.random() - 0.49) * 130
      engine.applyTick({ seriesId: SERIES, ts, price: close, volume: 2 })
    }
    if (sent >= BURST) clearInterval(timer)
  }, 60)
  return () => clearInterval(timer)
}

/** Has an agent's tool put an indicator on the chart. */
async function agent(engine: ChartEngine): Promise<string> {
  const { createChartMcpAdapter } =
    await import('@pairlens/fast-financial-charts/mcp')
  const reply = await createChartMcpAdapter(engine).execute('addIndicator', {
    type: 'BollingerBands',
    seriesId: SERIES,
    params: { period: 20, stdDev: 2 },
    color: COLOR.cyan,
  })
  const { id, type, pane } = reply as Record<string, unknown>
  return JSON.stringify({ id, type, pane })
}

const WAYS: ReadonlyArray<{ value: Way; label: string }> = [
  { value: 'react', label: 'With React' },
  { value: 'plain', label: 'Without React' },
]

/** React's own mark, crossed out for the other way. */
function Atom({ crossed }: { crossed: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="40"
      height="40"
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
    >
      <circle cx="20" cy="20" r="3.2" fill="currentColor" stroke="none" />
      {[0, 60, 120].map((turn) => (
        <ellipse
          key={turn}
          cx="20"
          cy="20"
          rx="17"
          ry="6.6"
          transform={`rotate(${turn} 20 20)`}
        />
      ))}
      {crossed && <path d="M5 35 35 5" strokeWidth="4.4" />}
    </svg>
  )
}

export default function Examples() {
  const [way, setWay] = useState<Way>('react')
  const [runs, setRuns] = useState<Runs>('minimal')
  const [file, setFile] = useState(EXAMPLES.react[0].file)
  const [reply, setReply] = useState('')
  const shown = EXAMPLES[way]
  const example = shown.find((one) => one.file === file) ?? shown[0]

  const open = (next: Way, name: string) => {
    const one = EXAMPLES[next].find((other) => other.file === name)!
    setWay(next)
    setFile(name)
    setRuns(one.runs)
    setReply('')
    track('code_example_viewed', { example: name })
  }

  return (
    <div className="charts-examples">
      <div
        className="charts-ways"
        role="group"
        aria-label="With or without React"
      >
        {WAYS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === way}
            onClick={() => {
              if (value === way) return
              // The other way of writing it opens on the same example.
              open(
                value,
                EXAMPLES[value].find((one) => one.runs === runs)!.file,
              )
            }}
          >
            <Atom crossed={value === 'plain'} />
            {label}
          </button>
        ))}
      </div>
      <ChipGroup
        filled
        label="Examples"
        options={shown.map((one) => ({ value: one.file, label: one.file }))}
        value={example.file}
        onValueChange={(name) => open(way, name)}
      />
      <div className="charts-pair">
        <CodeBlock
          key={example.file}
          className={example.code.split('\n').length > 16 ? 'charts-long' : ''}
          copyText={example.code}
        >
          <ScriptCode source={example.code} />
        </CodeBlock>
        <div className={cx('dark charts-result', ground('panel'))}>
          <div className="charts-plot">
            <LiveChart
              key={example.file}
              label="The chart that this code makes"
              look={HOUSE}
              live={false}
              options={{
                indicators:
                  example.runs === 'indicators'
                    ? [
                        instanceOf({ type: 'EMA', ink: 0 }, HOUSE),
                        instanceOf({ type: 'RSI', ink: 2 }, HOUSE),
                      ]
                    : [],
                defaultViewport: { type: 'last-bars', bars: 80 },
              }}
              onReady={(engine) => {
                if (example.runs === 'ticks') return burst(engine)
                if (example.runs === 'agent') {
                  agent(engine).then(setReply, () => {})
                }
              }}
            >
              <StillChart />
            </LiveChart>
          </div>
        </div>
      </div>
      <p className="charts-note" aria-live="polite">
        {example.note} {reply && <code>{reply}</code>}
      </p>
    </div>
  )
}
