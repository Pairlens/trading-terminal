// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bar under the preview: what the script printed, how the last run went,
 * and what it declared about itself.
 *
 * Scripts run in a Web Worker, so `print()` never reaches the browser's own
 * console. This is the only place to read it.
 */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Terminal, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'

import type { PreviewRun } from './indicator-preview'
import type { ConsoleLine } from '@/hooks/use-python-console'
import type { PythonLogLevel } from '@/lib/python/protocol'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { IndicatorScript } from '@/stores/indicator-scripts-store'
import { HEADER_ICON } from '@/components/chrome/header-chrome'
import { ERROR_LEVELS } from '@/hooks/use-python-console'
import { formatRelativeTime } from '@/lib/format-time'

const LEVEL_CLASS: Partial<Record<PythonLogLevel, string>> = {
  stderr: 'text-down-text',
  warning: 'text-caution',
  error: 'text-down-text',
}

/** Leveled lines say which level; a bare print() is only itself. */
const LEVEL_PREFIX: Partial<Record<PythonLogLevel, string>> = {
  info: 'INFO',
  warning: 'WARN',
  error: 'ERROR',
}

export function ScriptConsole({
  script,
  meta,
  run,
  failed,
  lines,
  onClear,
}: {
  script: IndicatorScript
  /** What the script declares, with the numbers its code holds now. */
  meta: CustomIndicatorMeta | null
  run: PreviewRun | null
  failed: boolean
  lines: Array<ConsoleLine>
  onClear: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const scroll = useRef<HTMLDivElement | null>(null)
  const pinned = useRef(true)

  // Follow the newest line, unless somebody scrolled up to read.
  useEffect(() => {
    const el = scroll.current
    if (el && open && pinned.current) el.scrollTop = el.scrollHeight
  }, [lines, open])

  const errors = lines.filter((line) => ERROR_LEVELS.has(line.level)).length
  const warnings = lines.filter((line) => line.level === 'warning').length

  return (
    <div className="flex shrink-0 flex-col border-t border-key">
      <div className="flex h-[42px] items-center gap-2 pr-2.5 pl-2 text-[13px] text-muted-foreground">
        <button
          type="button"
          aria-expanded={open}
          aria-label={t(
            open ? 'indicatorsPage.consoleHide' : 'indicatorsPage.consoleShow',
          )}
          onClick={() => setOpen(!open)}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-[9px] rounded-pick px-2 outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Terminal className="size-4 shrink-0" />
          <b className="font-semibold whitespace-nowrap text-foreground">
            {t('indicatorsPage.console')}
          </b>
          {lines.length > 0 ? (
            <span className="rounded-md bg-raised px-1.5 font-mono text-[11.5px] leading-5 text-foreground">
              {lines.length}
            </span>
          ) : null}
          <ChevronDown
            className={cn(
              'size-3.5 shrink-0 transition-transform',
              !open && 'rotate-180',
            )}
          />
        </button>
        <span className="min-w-0 truncate tabular-nums">
          {errors > 0 ? (
            <span className="mr-2 font-semibold text-down-text">
              {t('indicatorsPage.errors', { count: errors })}
            </span>
          ) : null}
          {warnings > 0 ? (
            <span className="mr-2 font-semibold text-caution">
              {t('indicatorsPage.warnings', { count: warnings })}
            </span>
          ) : null}
          {run ? (
            <>
              {t('indicatorsPage.barCount', { count: run.bars.length })}
              {', '}
              {t('indicatorsPage.computeTime', {
                ms: run.durationMs.toFixed(run.durationMs < 10 ? 1 : 0),
              })}
            </>
          ) : null}
        </span>
        <span className="flex-1" />
        {open && lines.length > 0 ? (
          <button
            type="button"
            onClick={onClear}
            aria-label={t('indicatorsPage.consoleClear')}
            title={t('indicatorsPage.consoleClear')}
            className={HEADER_ICON}
          >
            <Trash2 className="size-[15px]" />
          </button>
        ) : null}
        <About script={script} meta={meta} failed={failed} />
      </div>

      {open ? (
        <div
          ref={scroll}
          onScroll={(event) => {
            const el = event.currentTarget
            pinned.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 24
          }}
          className="h-36 overflow-y-auto bg-well px-4 py-3 font-mono text-[12px] leading-relaxed select-text"
        >
          {lines.length === 0 ? (
            <p className="text-muted-foreground">
              {t('indicatorsPage.consoleEmpty')}
            </p>
          ) : (
            lines.map((line) => (
              <pre
                key={line.id}
                className={cn(
                  'break-words whitespace-pre-wrap',
                  LEVEL_CLASS[line.level],
                )}
              >
                {LEVEL_PREFIX[line.level] ? (
                  <span className="mr-1.5 opacity-60">
                    {LEVEL_PREFIX[line.level]}
                  </span>
                ) : null}
                {line.text}
              </pre>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

/** How the script stands, and everything the last good run found in it. */
function About({
  script,
  meta,
  failed,
}: {
  script: IndicatorScript
  meta: CustomIndicatorMeta | null
  failed: boolean
}) {
  const { t } = useTranslation()
  const status =
    failed || script.metaError !== null
      ? t('indicatorsPage.statusError')
      : meta
        ? t('indicatorsPage.statusReady')
        : t('indicatorsPage.neverRun')
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          'flex h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-pick px-2 outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-raised aria-expanded:text-foreground',
          (failed || script.metaError !== null) && 'text-down-text',
        )}
      >
        <span className="truncate">{status}</span>
        <ChevronDown className="size-3.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        aria-label={t('indicatorsPage.aboutScript')}
        className="w-[330px] gap-0 rounded-2xl p-[18px]"
      >
        <h3 className="font-display text-xl leading-tight font-semibold tracking-[-0.04em]">
          {meta?.title ?? script.name}
        </h3>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
          {t('indicatorsPage.updated', {
            time: formatRelativeTime(script.updatedAt),
          })}
        </p>
        {meta ? <Declared meta={meta} /> : null}
      </PopoverContent>
    </Popover>
  )
}

function Declared({ meta }: { meta: CustomIndicatorMeta }) {
  const { t } = useTranslation()
  const drawn = [
    ...meta.series.map((series) => `${series.key} (${series.style})`),
    ...(
      [
        ['indicatorsPage.metaHlines', meta.hlines?.length],
        ['indicatorsPage.metaMarkers', meta.markers?.length],
        ['indicatorsPage.metaFills', meta.fills?.length],
        ['indicatorsPage.metaAlerts', meta.alerts?.length],
        ['indicatorsPage.metaRequests', meta.requests?.length],
      ] as const
    ).flatMap(([key, count]) => (count ? [t(key, { count })] : [])),
  ]
  const rows: Array<[string, string]> = [
    [
      meta.strategy
        ? t('indicatorsPage.kindStrategy')
        : t('indicatorsPage.kindIndicator'),
      [
        meta.pane === 'overlay'
          ? t('indicatorsPage.drawsOnPrice')
          : t('indicatorsPage.drawsBelow'),
        ...(meta.minBars === undefined
          ? []
          : [t('indicatorsPage.metaMinBars', { count: meta.minBars })]),
      ].join(', '),
    ],
    ...(meta.inputs.length > 0
      ? [
          [
            t('indicatorsPage.metaInputs'),
            meta.inputs
              .map((input) => `${input.key} = ${String(input.default)}`)
              .join(', '),
          ] as [string, string],
        ]
      : []),
    [t('indicatorsPage.metaSeries'), drawn.join(', ')],
    ...(meta.packages?.length
      ? [
          [t('indicatorsPage.metaPackages'), meta.packages.join(', ')] as [
            string,
            string,
          ],
        ]
      : []),
  ]
  return (
    <>
      <dl className="mt-3 grid gap-2.5 text-[13px] leading-[1.4]">
        {rows.map(([name, text]) => (
          <div key={name}>
            <dt className="text-[12.5px] text-muted-foreground">{name}</dt>
            <dd className="break-words">{text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3.5 text-[13px] leading-[1.42] text-pretty text-muted-foreground">
        {meta.strategy
          ? t('indicatorsPage.strategyBadgeHint')
          : t('indicatorsPage.indicatorBadgeHint')}{' '}
        {t('indicatorsPage.metaAvailableNote')}
      </p>
    </>
  )
}
