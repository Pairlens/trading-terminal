// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What the open script draws, with its numbers as tiles under it. */
import { useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { IndicatorPreview } from './indicator-preview'
import { InputTiles } from './knob-tiles'
import { ScriptConsole } from './script-console'
import { ScriptError } from './script-error'
import { ScriptValues, barAt, valueText } from './script-values'

import type { ReactNode } from 'react'
import type { PreviewRun } from './indicator-preview'
import type { PreviewParams } from './preview-params'
import type { RunError } from './use-script-run'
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
  run,
  result,
  error,
  loading,
  lines,
  knobs,
  params,
  onClearConsole,
  onOpenBacktest,
  onKnob,
  onTry,
  onDragged,
}: {
  script: IndicatorScript
  chips: ReactNode
  run: PreviewRun | null
  result: BacktestResult | null
  error: RunError | null
  /** What is being waited for, before there is a first picture. */
  loading: string | null
  lines: Array<ConsoleLine>
  knobs: ScriptKnobs
  params: PreviewParams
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

  return (
    <section
      aria-label={script.name}
      className={cn(PAGE_COLUMN_FLUSH, '@container')}
    >
      <div className="flex shrink-0 flex-wrap items-end gap-x-4 gap-y-2 px-[18px] pt-[18px] pb-3">
        <div className="min-w-0 flex-1 basis-[330px]">
          <h1 className="truncate pb-1 font-display text-[34px] leading-none font-bold tracking-[-0.055em]">
            {script.name}
          </h1>
          <div className="mt-2">{chips}</div>
        </div>
        {error || !run ? null : result ? (
          <NetProfit result={result} onOpen={onOpenBacktest} />
        ) : (
          <Latest run={run} hoverTs={hoverTs} />
        )}
      </div>

      {error ? (
        <ScriptError error={error} />
      ) : run ? (
        <>
          <div className="relative min-h-[120px] flex-1 overflow-hidden">
            <IndicatorPreview run={run} onHoverTsChange={setHoverTs} />
          </div>
          <ScriptValues run={run} hoverTs={hoverTs} />
          {inputs > 0 ? (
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
        </>
      ) : loading ? (
        <p
          role="status"
          className="m-auto flex items-center gap-2.5 text-sm text-muted-foreground"
        >
          <Spinner className="size-4" />
          {loading}
        </p>
      ) : (
        <div className="m-auto max-w-[42ch] px-6 text-center">
          <p className="text-[15px] font-semibold">
            {t('indicatorsPage.previewEmptyTitle')}
          </p>
          <p className="mt-1.5 text-[13px] leading-[1.45] text-balance text-muted-foreground">
            {t('indicatorsPage.previewEmptyDescription')}
          </p>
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
      className="group/net -m-1.5 shrink-0 cursor-pointer rounded-xl p-1.5 @min-[540px]:text-right outline-hidden hover:bg-well focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center gap-1 text-[12.5px] @min-[540px]:justify-end text-muted-foreground group-hover/net:text-foreground">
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
    <div className="max-w-full min-w-0 shrink-0 @min-[540px]:text-right">
      <span className="block truncate text-[12.5px] text-muted-foreground">
        {spec.title ?? spec.key}
      </span>
      <b className={cn(FIGURE, 'pb-1')}>{text}</b>
    </div>
  )
}
