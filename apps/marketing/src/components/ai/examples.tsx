// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Six things people ask the assistant, what it does about each, and what is on
// the screen afterwards.
import { cx, hue } from '@pairlens/design-system/classes'
import type { ReactNode } from 'react'
import type { Field } from '@pairlens/design-system/classes'
import type { Mark } from '@/components/desk/CandleChart'
import { CandleChart } from '@/components/desk/CandleChart'
import { Pane } from '@/components/desk/Pane'
import { PythonCode } from '@/components/desk/PythonCode'
import { money, reward, rsi, study } from '@/lib/market'

export interface Example {
  id: string
  hue: Field
  ask: string
  /** In the words the terminal uses for each tool. */
  did: ReadonlyArray<string>
  reply: string
  screen: ReactNode
}

const BITCOIN = study('BTC')

/** Candles are four hours apart and start on the 1st. */
const dayOf = (index: number) => 1 + Math.floor(index / 6)

const RSI = (() => {
  const all = rsi(BITCOIN.all)
  const step = 1000 / (BITCOIN.shown.length + 6)
  const points = all
    .slice(BITCOIN.skipped)
    .map((value, i) =>
      value === null
        ? ''
        : `${((i + 0.5) * step).toFixed(1)} ${(100 - value).toFixed(1)}`,
    )
    .filter(Boolean)
  const known = all.filter((value) => value !== null)
  const lowest = Math.min(...known)
  return {
    path: `M${points.join('L')}`,
    now: known[known.length - 1],
    lowest,
    lowestDay: dayOf(all.indexOf(lowest)),
  }
})()

/** Candles with three times the volume of the twenty before them. */
const SPIKES: ReadonlyArray<Mark> = BITCOIN.all.flatMap((candle, i) => {
  if (i < BITCOIN.skipped || i < 19) return []
  const last = BITCOIN.all.slice(i - 19, i + 1)
  const average = last.reduce((sum, { volume }) => sum + volume, 0) / 20
  const at = i - BITCOIN.skipped
  return candle.volume > average * 3 ? [{ at, text: 'Spike' }] : []
})
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five']

const SPIKE_SCRIPT = `from pairlens import (
    indicator, marker)
from pairlens.ta import sma

meta = indicator(
    title='Volume spikes',
    markers=[marker.shape('spike')],
)

def compute(ctx):
    avg = sma(ctx.volume, 20)
    return {
        'spike': ctx.volume > avg * 3}`

const CHAPTERS: ReadonlyArray<{ title: string; hue: Field }> = [
  { title: 'Price action and structure', hue: 'magenta' },
  { title: 'Catalysts', hue: 'gold' },
  { title: 'Trade setup', hue: 'green' },
  { title: 'Risk factors', hue: 'orange' },
]
const SOURCES = 14

const RESULTS = [
  { value: '41', of: 'trades' },
  { value: '58%', of: 'of them won' },
  { value: '+12.4%', of: 'return', side: 'ai-rose' },
  { value: '6.1%', of: 'worst drop', side: 'ai-fell' },
]
/** The example account, one point a week. */
const EQUITY =
  'M0 243 L42 222 L83 232 L125 206 L167 184 L208 194 L250 172 L292 146 L333 158 L375 135 L417 154 L458 187 L500 210 L542 198 L583 166 L625 142 L667 120 L708 130 L750 99 L792 76 L833 88 L875 62 L917 38 L958 50 L1000 28'

const BOARD: ReadonlyArray<{ name: string; hue: Field; area: string }> = [
  { name: 'Chart', hue: 'iris', area: '1 / 1 / 3 / 2' },
  { name: 'Funding', hue: 'gold', area: '1 / 2 / 2 / 3' },
  { name: 'Open interest', hue: 'cyan', area: '2 / 2 / 3 / 3' },
  { name: 'Order book', hue: 'green', area: '1 / 3 / 4 / 4' },
  { name: 'Liquidations', hue: 'orange', area: '3 / 1 / 4 / 3' },
]

export const EXAMPLES: ReadonlyArray<Example> = [
  {
    id: 'read',
    hue: 'cyan',
    ask: 'Is Bitcoin oversold on the four-hour chart?',
    did: ['Read candles', 'Compute strategy signals', 'Check 1h, 4h and 1d'],
    reply: `Bitcoin’s relative strength index (RSI) is ${RSI.now.toFixed(0)}, near the middle of its range. It fell to ${RSI.lowest.toFixed(0)} on ${RSI.lowestDay} December, below the usual oversold threshold of 30.`,
    screen: (
      <Pane title="BTC-USD, 4 hours">
        <CandleChart asset="BTC" />
        <div className="ai-rsi">
          <svg
            aria-hidden="true"
            viewBox="0 0 1000 100"
            preserveAspectRatio="none"
          >
            <path className="ai-rsi-low" d="M0 70H1000V100H0z" />
            <path className="ai-rsi-edge" d="M0 30H1000M0 70H1000" />
            <path className="ai-rsi-line" d={RSI.path} />
          </svg>
          <span>RSI 14</span>
          <span style={{ top: `${100 - RSI.now}%` }}>{RSI.now.toFixed(0)}</span>
        </div>
      </Pane>
    ),
  },
  {
    id: 'draw',
    hue: 'iris',
    ask: 'Mark my entry, stop and target on this chart',
    did: ['Read the chart state', 'Draw entry, stop and target'],
    reply: `I marked the entry at $${money('BTC', BITCOIN.close)}, the stop at $${money('BTC', BITCOIN.stop)} and the target at $${money('BTC', BITCOIN.target)}. The planned risk-to-reward ratio is 1 to ${reward('BTC')}.`,
    screen: (
      <Pane title="BTC-USD, 4 hours">
        <CandleChart asset="BTC" drawn="plan" />
      </Pane>
    ),
  },
  {
    id: 'research',
    hue: 'magenta',
    ask: 'Research Solana for me',
    did: ['Search the web', 'Read candles', 'Run deep research'],
    reply:
      'I compared the latest news with Solana’s price action. The report links to the sources so you can check them yourself.',
    screen: (
      <Pane title="SOL research">
        <div className="ai-report">
          <div>
            {CHAPTERS.map(({ title, hue: tint }) => (
              <p
                key={title}
                className="ai-chapter desk-pop"
                style={{ color: `var(--field-${tint})` }}
              >
                {title}
              </p>
            ))}
          </div>
          <div>
            <div className="ai-sources" aria-hidden="true">
              {Array.from({ length: SOURCES }, (_, i) => (
                <span key={i} className="desk-pop">
                  {i + 1}
                </span>
              ))}
            </div>
            <p className="desk-quiet">
              Example report: {SOURCES} sources, each one a link you can open.
            </p>
          </div>
        </div>
      </Pane>
    ),
  },
  {
    id: 'script',
    hue: 'green',
    ask: 'Write an indicator that flags volume spikes',
    did: ['Create a new script', 'Validate the script', 'Add it to the chart'],
    reply: `The Python indicator flagged ${COUNT[SPIKES.length] ?? SPIKES.length} spikes in December where volume exceeded three times the 20-candle average.`,
    screen: (
      <div className="ai-script">
        <Pane title="Volume spikes" className="ai-script-code">
          <PythonCode source={SPIKE_SCRIPT} />
        </Pane>
        <Pane title="BTC-USD, 4 hours">
          <CandleChart asset="BTC" marks={SPIKES} />
        </Pane>
      </div>
    ),
  },
  {
    id: 'backtest',
    hue: 'gold',
    ask: 'Backtest an EMA pullback on Ether',
    did: ['Create a new script', 'Run a backtest', 'Create a paper bot'],
    reply:
      'I tested the strategy on historical prices and saved it as a practice bot. The bot is off until you start it.',
    screen: (
      <Pane title="EMA pullback on ETH, 1 hour">
        <div className="ai-backtest">
          <dl>
            {RESULTS.map(({ value, of, side }) => (
              <div key={of}>
                <dt>{of}</dt>
                <dd className={side}>{value}</dd>
              </div>
            ))}
          </dl>
          <svg
            aria-hidden="true"
            viewBox="0 0 1000 260"
            preserveAspectRatio="none"
          >
            <path
              className="ai-equity-fill"
              d={`${EQUITY} L1000 260 L0 260z`}
            />
            <path className="ai-equity desk-draws" pathLength={1} d={EQUITY} />
          </svg>
          <p className="desk-quiet">
            Example numbers. Past results do not promise future ones.
          </p>
        </div>
      </Pane>
    ),
  },
  {
    id: 'board',
    hue: 'orange',
    ask: 'Build a workspace for perpetual futures',
    did: ['List the panes available', 'Create the workspace'],
    reply:
      'I saved a workspace called Perps desk. You can now see funding, open interest and liquidations alongside the chart.',
    screen: (
      <Pane title="Perps desk">
        <div className="ai-board">
          {BOARD.map(({ name, hue: tint, area }) => (
            <div
              key={name}
              className={cx('desk-pop', hue(tint))}
              style={{ gridArea: area }}
            >
              {name}
            </div>
          ))}
        </div>
      </Pane>
    ),
  },
]
