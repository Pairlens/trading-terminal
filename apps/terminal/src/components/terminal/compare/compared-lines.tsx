// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is on the chart now: a solid block per line, in its colour, with how far
 * it has moved over the candles in view. They move when the chart is scrolled,
 * and the line above them says since when.
 *
 * A pair that cannot be drawn says why in its own block.
 */
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useClearCompare } from './use-clear-compare'
import { useComparedLines } from './use-compared-lines'
import { useLineMoves } from './use-line-moves'
import { VenueKey } from './venue-key'
import type { CSSProperties, RefObject } from 'react'
import type { Chart, CompareMode } from '@pairlens/fast-financial-charts/types'

import type { ComparedLine } from './use-compared-lines'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { useSourceNames } from '@/components/omni-search/search-sources'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { formatMove } from '@/lib/format-move'

const SCALES: Array<{ mode: CompareMode; labelKey: string }> = [
  { mode: 'indexed', labelKey: 'chart.compare.scaleIndexed' },
  { mode: 'price', labelKey: 'chart.compare.scalePrice' },
  { mode: 'dual-axis', labelKey: 'chart.compare.scaleDualAxis' },
]

export function ComparedLines({
  ref,
  chartRef,
  events,
}: {
  ref: RefObject<HTMLDivElement | null>
  chartRef: RefObject<Chart | null>
  events: ChartEvents
}) {
  const { t } = useTranslation()
  const { compareSymbols, compareScaleMode, chartTimeframe } = useChartConfig()
  const { removeCompareSymbol, setCompareScaleMode } = useChartActions()
  const clear = useClearCompare('panel')
  const lines = useComparedLines()
  const { moves, span } = useLineMoves({ chartRef, events, lines })

  // One that is only pointed at in the list has no block yet: the list would
  // jump under the pointer.
  if (compareSymbols.length === 0) return null

  return (
    <div className="compare-lines">
      <div className="compare-lines-head">
        <SinceWhen from={span?.from ?? null} timeframe={chartTimeframe} />
        <button
          type="button"
          className="compare-clear"
          // The hand stays on the search, ready for the next pair.
          onMouseDown={(event) => event.preventDefault()}
          onClick={clear}
        >
          {t('indicators.picker.clearAll')}
        </button>
      </div>
      <div ref={ref} className="compare-blocks">
        {lines
          .filter((line) => line.kind !== 'looked')
          .map((line) => (
            <Block
              key={line.id}
              line={line}
              percent={moves.get(line.id)?.percent ?? null}
              onRemove={
                line.kind === 'added'
                  ? () => removeCompareSymbol(line.id)
                  : undefined
              }
            />
          ))}
      </div>
      <div
        role="radiogroup"
        aria-label={t('chart.compare.scaleMode')}
        className="compare-scales"
      >
        {SCALES.map(({ mode, labelKey }) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={mode === compareScaleMode}
            onClick={() => setCompareScaleMode(mode)}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** "Since 24 Dec, 14:00": where the counting starts, which is what is in view. */
function SinceWhen({
  from,
  timeframe,
}: {
  from: number | null
  timeframe: string
}) {
  const { t, i18n } = useTranslation()
  const start = from === null ? null : new Date(from)
  const time = start?.toLocaleString(i18n.language, {
    day: 'numeric',
    month: 'short',
    ...(start.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: 'numeric' }),
    ...(/^\d+(s|m|h)$/.test(timeframe)
      ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : {}),
  })
  return (
    <p className="compare-since">
      {time ? t('chart.compare.since', { time }) : '\u00a0'}
    </p>
  )
}

function Block({
  line,
  percent,
  onRemove,
}: {
  line: ComparedLine
  percent: number | null
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      className="compare-block"
      data-line={line.id}
      style={{ '--line': line.color } as CSSProperties}
    >
      <span className="compare-block-name">{line.name}</span>
      {line.state === 'ready' || line.state === 'loading' ? (
        <span
          className="compare-block-move"
          data-waiting={percent === null || undefined}
        >
          {percent === null ? '' : formatMove(percent)}
        </span>
      ) : (
        <WhyNot line={line} />
      )}
      {onRemove ? (
        <button
          type="button"
          className="compare-block-remove"
          aria-label={t('chart.compare.remove', { name: line.name })}
          onClick={onRemove}
        >
          <X />
        </button>
      ) : null}
    </div>
  )
}

/** Why there is no line, and what would bring it. */
function WhyNot({ line: { market, state } }: { line: ComparedLine }) {
  const { t } = useTranslation()
  const venue = useSourceNames()(market)
  if (state === 'missing' || state === 'sealed') {
    const sealed = state === 'sealed'
    return (
      <VenueKey className="compare-block-why" market={market} sealed={sealed}>
        {sealed
          ? t('layout.paneCredentials.sealedTitle', { venue })
          : t('layout.paneCredentials.connectAction', { venue })}
      </VenueKey>
    )
  }
  return (
    <span className="compare-block-why">
      {state === 'desktop'
        ? t('chart.compare.desktopOnly', { venue })
        : t('chart.compare.noCandles', { venue })}
    </span>
  )
}
