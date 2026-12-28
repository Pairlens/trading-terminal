// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the open script draws, with its numbers as tiles under it. Before it
 * has drawn anything: the candles it will draw on, and the way to do it.
 */
import { useMemo, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { IndicatorPreview } from './indicator-preview'
import { InputTiles } from './knob-tiles'
import { ChartNote, FirstRun, RunEdited } from './run-buttons'
import { ScriptConsole } from './script-console'
import { ScriptError } from './script-error'
import { ScriptValues, barAt, valueText } from './script-values'

import type { ReactNode, Ref } from 'react'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { Picture, PreviewRun } from './indicator-preview'
import type { PreviewParams } from './preview-params'
import type { RunError, RunTarget } from './use-script-run'
import type { ConsoleLine } from '@/hooks/use-python-console'
import type { BacktestResult } from '@/lib/indicators/backtest'
import type { KnobValue, ScriptKnobs } from '@/lib/indicators/script-knobs'
import type { IndicatorScript } from '@/stores/indicator-scripts-store'
import { PAGE_COLUMN_FLUSH } from '@/components/chrome/page-chrome'
import { formatMove, moveClass } from '@/lib/format-move'
import { metaWithKnobs } from '@/lib/indicators/script-knobs'

export function ScriptPreview({
  script,
  chips,
  target,
  candles,
  run,
  result,
  error,
  loading,
  edited,
  cold,
  runRef,
  lines,
  knobs,
  params,
  onRun,
  onClearConsole,
  onOpenBacktest,
  onKnob,
  onTry,
  onDragged,
}: {
  script: IndicatorScript
  chips: ReactNode
  target: RunTarget
  /** What it will be drawn on, once they are here. */
  candles: Array<ChartBar> | null
  run: PreviewRun | null
  result: BacktestResult | null
  error: RunError | null
  /** What is being waited for, or null when nothing is. */
  loading: string | null
  /** The code is not the code that ran last. */
  edited: boolean
  /** Python has not started yet. */
  cold: boolean
  /** The Run on the chart, while there is one. */
  runRef: Ref<HTMLButtonElement>
  lines: Array<ConsoleLine>
  knobs: ScriptKnobs
  params: PreviewParams
  onRun: (from: 'chart' | 'edited') => void
  onClearConsole: () => void
  onOpenBacktest: () => void
  onKnob: (id: string, value: KnobValue) => void
  onTry: (key: string, value: KnobValue) => void
  onDragged: () => void
}) {
  const { t } = useTranslation()
  const [hoverTs, setHoverTs] = useState<number | null>(null)
  const inputs = run?.meta.inputs.length ?? 0
  const declared = run?.meta ?? script.meta
  const meta = useMemo(
    () => (declared ? metaWithKnobs(declared, knobs) : null),
    [declared, knobs],
  )

  const area = useRef<HTMLDivElement | null>(null)
  const waits = !run && !loading
  const bars = run?.bars ?? candles
  const picture: Picture | null = bars
    ? { bars, timeframe: run?.timeframe ?? target.timeframe, run }
    : null

  return (
    <section
      aria-label={script.name}
      className={cn(PAGE_COLUMN_FLUSH, '@container')}
    >
      {/* The figure comes with the first run. Its place is kept, so nothing
          moves for it, unless the column is too narrow for both. */}
      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-x-4 px-[18px] pt-[18px] pb-3">
        <h1 className="col-span-2 self-end @min-[440px]:col-span-1 truncate pb-1 font-display text-[34px] leading-none font-bold tracking-[-0.055em]">
          {script.name}
        </h1>
        <div className="col-span-2 mt-2 @min-[620px]:col-span-1">{chips}</div>
        <div className="col-span-2 row-start-2 flex min-w-0 items-end @min-[440px]:col-span-1 @min-[440px]:col-start-2 @min-[440px]:row-start-1 @min-[440px]:min-h-[57px] @min-[440px]:justify-end @min-[620px]:row-span-2">
          {error || !run ? null : result ? (
            <NetProfit result={result} onOpen={onOpenBacktest} />
          ) : (
            <Latest run={run} hoverTs={hoverTs} />
          )}
        </div>
      </div>

      {error ? (
        <ScriptError
          error={error}
          action={
            loading ? null : (
              <RunEdited
                label={t(
                  edited
                    ? 'indicatorsPage.runChanges'
                    : 'indicatorsPage.runAgain',
                )}
                buttonRef={runRef}
                onRun={() => onRun('edited')}
              />
            )
          }
        />
      ) : (
        <div
          ref={area}
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="relative min-h-[120px] flex-1 overflow-hidden">
            {picture ? (
              <div
                inert={waits}
                className={cn(
                  'h-full transition-opacity duration-500 ease-settle',
                  waits && 'opacity-30',
                )}
              >
                <IndicatorPreview
                  picture={picture}
                  areaRef={area}
                  onHoverTsChange={setHoverTs}
                />
              </div>
            ) : null}
            {!run && loading && picture ? (
              <i aria-hidden className="script-reading" />
            ) : null}
            {waits ? (
              <FirstRun
                pair={target.pair}
                cold={cold}
                buttonRef={runRef}
                onRun={() => onRun('chart')}
              />
            ) : loading ? (
              <ChartNote>
                <p
                  role="status"
                  className={cn(
                    'flex h-9 items-center gap-2.5 rounded-chip bg-raised px-3.5 text-[13.5px] font-medium',
                    // Most runs over a picture are done before it is read.
                    run &&
                      'fill-mode-backwards delay-500 duration-200 animate-in fade-in-0',
                  )}
                >
                  <Spinner className="size-4" />
                  {loading}
                </p>
              </ChartNote>
            ) : edited ? (
              <ChartNote>
                <RunEdited
                  label={t('indicatorsPage.runChanges')}
                  buttonRef={runRef}
                  onRun={() => onRun('edited')}
                />
              </ChartNote>
            ) : null}
          </div>
          {run ? <ScriptValues run={run} hoverTs={hoverTs} /> : null}
          {run && inputs > 0 ? (
            <div className="max-h-[42%] shrink-0 overflow-y-auto px-3.5 pb-3.5 [scrollbar-width:none]">
              <InputTiles
                meta={run.meta}
                knobs={knobs}
                params={params}
                // Up to four stand in one row; more of them get smaller.
                small={inputs > 2}
                className={cn(
                  inputs === 1
                    ? 'grid-cols-1'
                    : inputs === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-2',
                  inputs > 3 && '@min-[520px]:grid-cols-4',
                )}
                onKnob={onKnob}
                onTry={onTry}
                onDragged={onDragged}
              />
            </div>
          ) : null}
        </div>
      )}

      <ScriptConsole
        script={script}
        meta={meta}
        run={error ? null : run}
        failed={error !== null}
        lines={lines}
        onClear={onClearConsole}
      />
    </section>
  )
}

const FIGURE =
  'block truncate font-display text-[34px] leading-none font-bold tracking-[-0.05em] tabular-nums'

/** A strategy's figure is what it made, and the way to how it made it. */
function NetProfit({
  result,
  onOpen,
}: {
  result: BacktestResult
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const net = result.stats.netProfitPercent * 100
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group/net -m-1.5 shrink-0 cursor-pointer rounded-xl p-1.5 outline-hidden @min-[440px]:text-right hover:bg-well focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center gap-1 text-[12.5px] text-muted-foreground @min-[440px]:justify-end group-hover/net:text-foreground">
        {t('indicatorsPage.backtestNetProfit')}
        <ArrowRight className="size-3.5" />
      </span>
      <b className={cn(FIGURE, 'pb-1', moveClass(net))}>{formatMove(net)}</b>
    </button>
  )
}

/** The first thing an indicator draws, on the candle being looked at. */
function Latest({ run, hoverTs }: { run: PreviewRun; hoverTs: number | null }) {
  const spec = run.meta.series.find((series) => series.style !== 'background')
  if (!spec) return null
  const point = run.points.at(barAt(run.bars, hoverTs)) as
    Record<string, unknown> | undefined
  const text = valueText(
    point?.[spec.key],
    run.meta.precision ??
      (Math.abs(Number(point?.[spec.key])) >= 1 ? 2 : undefined),
    run.meta.format,
  )
  return (
    <div className="max-w-full min-w-0 shrink-0 @min-[440px]:text-right">
      <span className="block truncate text-[12.5px] text-muted-foreground">
        {spec.title ?? spec.key}
      </span>
      <b className={cn(FIGURE, 'pb-1')}>{text}</b>
    </div>
  )
}
