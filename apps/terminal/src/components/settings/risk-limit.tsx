// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One risk limit, as a bar.
 *
 * The filled part is what you have used, the cream part is where orders stop,
 * and the gap between them is what you have left. Dragging moves the cream
 * part. The number on the right is the same limit and can be typed, which is
 * also the only way past the end of the bar.
 *
 * Nothing is saved until the hand lets go: the limit is read before every
 * order, and it should never be some number the bar was passing through.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { Segments } from './settings-kit'
import type { BreachAction } from '@/stores/risk-config-store'

const ACTIONS: ReadonlyArray<{ value: BreachAction; labelKey: string }> = [
  { value: 'block_all', labelKey: 'settings.risk.actionBlockAll' },
  { value: 'block_buys', labelKey: 'settings.risk.actionBlockBuys' },
  { value: 'warn', labelKey: 'settings.risk.actionWarn' },
  { value: 'off', labelKey: 'settings.risk.actionOff' },
]

const STOP_TEXT: Record<Exclude<BreachAction, 'off'>, string> = {
  block_all: 'settings.risk.stopsAll',
  block_buys: 'settings.risk.stopsBuys',
  warn: 'settings.risk.warnsHere',
}

/**
 * Where the bar ends. Its usual end, or further out once what it has to show
 * no longer fits.
 */
export function barEnd(usual: number, limit: number, used: number): number {
  const most = Math.max(limit, used)
  if (most <= usual) return usual
  const step = 10 ** Math.floor(Math.log10(most))
  return Math.ceil((most * 1.25) / step) * step
}

/** What was typed, or null when it is not a limit. Empty and 0 mean none. */
export function readLimit(text: string, whole: boolean): number | null {
  const cleaned = text.trim().replace(',', '.').replace(/%$/, '').trim()
  if (cleaned === '') return 0
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0) return null
  return whole ? Math.floor(value) : Math.round(value * 100) / 100
}

export function RiskLimit({
  title,
  description,
  limit,
  action,
  used,
  usedText,
  usualEnd,
  step,
  startAt,
  percent = false,
  onChange,
}: {
  title: string
  description: string
  /** 0 is no limit. */
  limit: number
  action: BreachAction
  used: number
  usedText: string
  usualEnd: number
  step: number
  /** The limit somebody gets who only says what should happen at it. */
  startAt: number
  percent?: boolean
  onChange: (next: { limit?: number; action?: BreachAction }) => void
}) {
  const { t } = useTranslation()
  // Where the bar is while it is being dragged.
  const [held, setHeld] = useState<number | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const latest = useRef<number | null>(null)

  const off = held === null && (action === 'off' || limit <= 0)
  const shown = held ?? (off ? 0 : limit)
  // The scale stays put under the hand and settles once it lets go.
  const [end, setEnd] = useState(() => barEnd(usualEnd, limit, used))
  useEffect(() => {
    if (held === null) setEnd(barEnd(usualEnd, limit, used))
  }, [held, limit, usualEnd, used])

  const save = (next: number) => {
    onChange({
      limit: next,
      // A limit nobody acts on is not a limit.
      ...(next > 0 && action === 'off' ? { action: 'block_all' as const } : {}),
    })
  }
  const letGo = () => {
    const next = latest.current
    latest.current = null
    setHeld(null)
    if (next !== null && (next !== limit || action === 'off')) save(next)
  }

  const doing = action === 'off' ? 'block_all' : action
  const share = (value: number) => Math.min(100, (value / end) * 100)
  const usedInside = share(used) > 17
  // A low limit leaves no room between the two, so the words cross over.
  const squeezed = !off && !usedInside && share(shown) - share(used) < 18
  const unit = percent ? '%' : ''

  return (
    <div className="border-t border-key pt-[15px] pb-[17px]">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[22px] gap-y-2.5 @[760px]/set:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="min-w-0">
          <b className="block font-display text-xl leading-[1.1] font-semibold tracking-[-0.04em]">
            {title}
          </b>
          <span className="block text-[13.5px] leading-[1.4] text-pretty text-muted-foreground">
            {description}
          </span>
        </div>
        <Segments
          label={title}
          className="col-span-2 row-start-2 justify-self-start @[760px]/set:col-span-1 @[760px]/set:col-start-2 @[760px]/set:row-start-1"
          value={off ? 'off' : doing}
          options={ACTIONS.map((a) => ({
            value: a.value,
            label: t(a.labelKey),
          }))}
          onChange={(next) =>
            onChange({
              action: next,
              ...(next !== 'off' && limit <= 0 ? { limit: startAt } : {}),
            })
          }
        />
        <label className="flex min-w-24 cursor-text items-baseline justify-end font-display text-[42px] leading-none font-bold tracking-[-0.06em] tabular-nums">
          <input
            aria-label={title}
            inputMode={percent ? 'decimal' : 'numeric'}
            autoComplete="off"
            spellCheck={false}
            value={typed ?? (off ? '' : String(shown))}
            placeholder={t('settings.risk.actionOff')}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              if (typed === null) return
              const next = readLimit(typed, !percent)
              setTyped(null)
              if (next !== null && next !== (off ? 0 : limit)) save(next)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape' && typed !== null) {
                // The dialog would close on it, and this only wants its number
                // back.
                e.stopPropagation()
                setTyped(null)
              }
            }}
            className="[field-sizing:content] min-w-[1ch] max-w-[5ch] rounded-pick bg-transparent text-right outline-hidden placeholder:text-foreground focus-visible:bg-key focus-visible:px-1.5 focus-visible:placeholder:text-muted-foreground"
          />
          {percent && !off ? (
            <span className="text-[0.6em] tracking-[-0.03em] text-muted-foreground">
              %
            </span>
          ) : null}
        </label>
      </div>

      <div className="relative mt-3 flex h-11 overflow-hidden rounded-xl bg-key text-[13.5px] font-semibold whitespace-nowrap select-none focus-within:ring-2 focus-within:ring-foreground focus-within:ring-offset-2 focus-within:ring-offset-popover">
        <span
          className="flex shrink-0 items-center overflow-hidden bg-primary text-primary-foreground transition-[width] duration-200"
          style={{ width: `${share(used)}%` }}
        >
          {usedInside ? (
            <span className="hidden truncate pl-3.5 @[560px]/set:block">
              {usedText}
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 items-center">
          {usedInside || squeezed ? null : (
            <span className="hidden pl-3 @[560px]/set:block">{usedText}</span>
          )}
        </span>
        {off ? null : (
          <span
            className={cn(
              'absolute inset-y-0 right-0 flex items-center overflow-hidden',
              doing === 'warn'
                ? 'bg-card text-foreground'
                : 'bg-solid text-solid-foreground',
            )}
            style={{ left: `${share(shown)}%` }}
          >
            <i
              aria-hidden
              className="ml-[11px] h-7 w-1.5 shrink-0 rounded-[3px] bg-current"
            />
            {share(shown) > 82 ? null : (
              <span className="truncate pl-[13px]">{t(STOP_TEXT[doing])}</span>
            )}
            {squeezed ? (
              <span className="ml-auto hidden px-3.5 font-medium @[560px]/set:block">
                {usedText}
              </span>
            ) : null}
          </span>
        )}
        <input
          type="range"
          aria-label={title}
          aria-valuetext={
            off ? t('settings.risk.actionOff') : `${shown}${unit}`
          }
          min={step}
          max={end}
          step={step}
          value={off ? end : Math.min(end, Math.max(step, shown))}
          onChange={(e) => {
            latest.current = Number(e.target.value)
            setHeld(latest.current)
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyUp={letGo}
          onBlur={letGo}
          className="absolute inset-0 m-0 size-full cursor-ew-resize touch-pan-y opacity-0"
        />
      </div>
      {/* Narrow, the bar has room for one sentence. */}
      <p className="mt-2 text-[13.5px] font-medium @[560px]/set:hidden">
        {usedText}
      </p>
    </div>
  )
}
