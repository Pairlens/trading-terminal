// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// From "what do you build with?" to a first chart: the packages to install, and
// code on the left with the chart that code makes on the right.
import { ChipGroup, CodeBlock, Step } from '@pairlens/design-system'
import { code, cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useState } from 'react'
import { LiveChart } from './LiveChart'
import { ScriptCode } from './ScriptCode'
import { StillChart } from './StillChart'
import { EXAMPLES } from './examples'
import { FRAMEWORKS, MANAGERS, Mark, startOf } from './frameworks'
import { COLOR, HOUSE } from './look'
import { MINUTE, SERIES, last } from './market'
import { instanceOf } from './play/indicators'
import type { Chart } from '@pairlens/fast-financial-charts'
import type { Runs } from './examples'
import type { Framework, Way } from './frameworks'
import { track } from '@/scripts/analytics-events'

const BURST = 300

/** Three hundred ticks, ten at a time. */
function burst(chart: Chart): () => void {
  let { ts, close } = last()
  let sent = 0
  const timer = setInterval(() => {
    for (let i = 0; i < 10; i++, sent++) {
      ts += MINUTE / 12
      close += (Math.random() - 0.49) * 130
      chart.applyTick({ seriesId: SERIES, ts, price: close, volume: 2 })
    }
    if (sent >= BURST) clearInterval(timer)
  }, 60)
  return () => clearInterval(timer)
}

/** Has an agent's tool put an indicator on the chart. */
async function agent(chart: Chart): Promise<string> {
  const { createChartMcpAdapter } =
    await import('@pairlens/fast-financial-charts/mcp')
  const reply = await createChartMcpAdapter(chart).execute('addIndicator', {
    type: 'BollingerBands',
    seriesId: SERIES,
    params: { period: 20, stdDev: 2 },
    color: COLOR.cyan,
  })
  const { id, type, pane } = reply as Record<string, unknown>
  return JSON.stringify({ id, type, pane })
}

function Install({ packages, note }: Framework) {
  const [manager, setManager] =
    useState<(typeof MANAGERS)[number]['value']>('npm')
  const { command } = MANAGERS.find(({ value }) => value === manager)!
  const all = packages.join(' ')
  return (
    <div className="charts-install">
      <ChipGroup
        filled
        label="Package manager"
        options={MANAGERS}
        value={manager}
        onValueChange={setManager}
      />
      <CodeBlock key={`${manager} ${all}`} copyText={`${command} ${all}`}>
        <span className={code.key}>{command}</span> {packages.join(' \\\n  ')}
      </CodeBlock>
      <p>{note}</p>
    </div>
  )
}

function Examples({
  way,
  runs,
  onOpen,
}: {
  way: Way
  runs: Runs
  onOpen: (runs: Runs) => void
}) {
  const [reply, setReply] = useState('')
  const shown = EXAMPLES[way]
  const example = shown.find((one) => one.runs === runs)!
  return (
    <div className="charts-examples">
      <ChipGroup
        filled
        label="Examples"
        options={shown.map((one) => ({ value: one.runs, label: one.file }))}
        value={runs}
        onValueChange={onOpen}
      />
      <div className="charts-pair">
        <CodeBlock
          key={`${way} ${runs}`}
          className={example.code.split('\n').length > 16 ? 'charts-long' : ''}
          copyText={example.code}
        >
          <ScriptCode source={example.code} />
        </CodeBlock>
        <div className={cx('dark charts-result', ground('panel'))}>
          <div className="charts-plot">
            <LiveChart
              key={runs}
              label="The chart that this code makes"
              look={HOUSE}
              live={false}
              options={{
                indicators:
                  runs === 'indicators'
                    ? [
                        instanceOf({ type: 'EMA', ink: 0 }, HOUSE),
                        instanceOf({ type: 'RSI', ink: 2 }, HOUSE),
                      ]
                    : [],
                defaultViewport: { type: 'last-bars', bars: 80 },
              }}
              onReady={(chart) => {
                if (runs === 'ticks') return burst(chart)
                if (runs === 'agent') agent(chart).then(setReply, () => {})
              }}
            >
              <StillChart />
            </LiveChart>
          </div>
        </div>
      </div>
      <p className="charts-note" aria-live="polite">
        {example.note} {runs === 'agent' && reply && <code>{reply}</code>}
      </p>
    </div>
  )
}

export default function GetStarted() {
  const [way, setWay] = useState<Way>('react')
  const [runs, setRuns] = useState<Runs>('minimal')
  const framework = FRAMEWORKS.find(({ value }) => value === way)!

  const open = (next: Way, asked: Runs) => {
    setWay(next)
    setRuns(asked)
    track('code_example_viewed', { example: asked, framework: next })
  }

  // The logos at the top of the page, and an address that ends in one of them.
  useEffect(() => {
    const show = (hash: string) => {
      const asked = FRAMEWORKS.find(
        ({ value }) => hash === `#${startOf(value)}`,
      )
      if (asked && asked.value !== way) open(asked.value, runs)
    }
    const arrive = () => show(location.hash)
    // Astro's router goes to a part of the page without a `hashchange`.
    const press = ({ target }: MouseEvent) => {
      const link = (target as Element).closest('a')
      if (link) show(link.hash)
    }
    arrive()
    addEventListener('hashchange', arrive)
    document.addEventListener('click', press)
    return () => {
      removeEventListener('hashchange', arrive)
      document.removeEventListener('click', press)
    }
  }, [way, runs])

  return (
    <div className="charts-start">
      {FRAMEWORKS.map(({ value }) => (
        <span key={value} id={startOf(value)} />
      ))}
      <Step number={1} hue="green" as="h3">
        Pick what you build with
      </Step>
      <div
        className="charts-ways"
        role="group"
        aria-label="What you build with"
      >
        {FRAMEWORKS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === way}
            onClick={() => {
              if (value === way) return
              // The address says it too, for whoever shares or reloads it.
              history.replaceState(history.state, '', `#${startOf(value)}`)
              // Opens on the same example.
              open(value, runs)
            }}
          >
            <Mark of={value} />
            {label}
          </button>
        ))}
      </div>
      <Step number={2} hue="iris" as="h3">
        Install it
      </Step>
      <Install {...framework} />
      <Step number={3} hue="orange" as="h3">
        Copy a working example
      </Step>
      <Examples way={way} runs={runs} onOpen={(next) => open(way, next)} />
    </div>
  )
}
