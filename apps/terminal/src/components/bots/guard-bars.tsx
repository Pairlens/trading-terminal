// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How much a bot may bet and what stops it, as bars you drag.
 *
 * One block per unit where a unit means something: a trade, a lost trade, a
 * candle. Dragging to nothing is no limit, which is how every new bot starts.
 * The number beside the name can be typed, and is the only way past the end of
 * the bar.
 *
 * `percent` values are STORED as fractions and SHOWN as percents. This file is
 * the one place that converts, because two copies of that rule are how a bot
 * ends up betting 1000% of its equity.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { BotGuardConfig, BotSizing } from '@pairlens/bot-engine/types'
import { readLimit } from '@/components/settings/risk-limit'
import { Segments } from '@/components/settings/settings-kit'
import { quoteMoney } from '@/lib/bots/quote-money'

export type GuardKey = keyof BotGuardConfig

type GuardBar = {
  key: GuardKey
  labelKey: string
  hintKey: string
  /** Where the bar ends, in what it shows. */
  end: number
  blocks: number
  step: number
  percent?: boolean
  money?: boolean
}

export const GUARD_BARS: ReadonlyArray<GuardBar> = [
  {
    key: 'maxDailyLossPercent',
    labelKey: 'botsPage.guards.dailyLoss',
    hintKey: 'botsPage.guardDailyLossHint',
    end: 10,
    blocks: 10,
    step: 0.5,
    percent: true,
  },
  {
    key: 'maxTradesPerDay',
    labelKey: 'botsPage.guardTradeCap',
    hintKey: 'botsPage.guardTradeCapHint',
    end: 12,
    blocks: 12,
    step: 1,
  },
  {
    key: 'maxPositionQuote',
    labelKey: 'botsPage.guards.position',
    hintKey: 'botsPage.guardPositionCapHint',
    end: 10_000,
    blocks: 10,
    step: 500,
    money: true,
  },
  {
    key: 'maxConsecutiveLosses',
    labelKey: 'botsPage.guardLossStreak',
    hintKey: 'botsPage.guardLossStreakHint',
    end: 8,
    blocks: 8,
    step: 1,
  },
  {
    key: 'cooldownBars',
    labelKey: 'botsPage.guards.cooldown',
    hintKey: 'botsPage.guardCooldownHint',
    end: 12,
    blocks: 12,
    step: 1,
  },
]

/** The guard as a number on its bar, 0 when there is none. */
const toShown = (bar: GuardBar, stored: number | undefined): number =>
  stored === undefined
    ? 0
    : bar.percent
      ? Math.round(stored * 100 * 100) / 100
      : stored

/** What to store for it. No limit is the absence of one, never a zero. */
export const toStored = (bar: GuardBar, shown: number): number | undefined =>
  shown > 0 ? (bar.percent ? shown / 100 : shown) : undefined

export function GuardBars({
  guards,
  quote,
  used,
  stopped = null,
  onChange,
  onDrag,
}: {
  guards: BotGuardConfig
  quote: string
  /** How much of each limit is gone, in what the bar shows. */
  used?: Partial<Record<GuardKey, number>>
  /** The guard that stopped the bot: its bar turns to the colour that waits. */
  stopped?: GuardKey | null
  onChange: (guards: BotGuardConfig) => void
  /** Every step of a drag, for a picture that replays while you hold it. */
  onDrag?: (guards: BotGuardConfig) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-3">
      {GUARD_BARS.map((bar) => {
        const next = (shown: number): BotGuardConfig => ({
          ...guards,
          [bar.key]: toStored(bar, shown),
        })
        const text = (value: number) =>
          bar.percent
            ? `${value}%`
            : bar.money
              ? quoteMoney(value, quote, { whole: true })
              : bar.key === 'cooldownBars'
                ? t('botsPage.guards.candles', { count: value })
                : String(value)
        return (
          <Bar
            key={bar.key}
            label={t(bar.labelKey)}
            hint={t(bar.hintKey)}
            value={toShown(bar, guards[bar.key])}
            used={used?.[bar.key]}
            end={bar.end}
            blocks={bar.blocks}
            step={bar.step}
            whole={!bar.percent}
            stopped={stopped === bar.key}
            text={text}
            none={t('botsPage.noLimit')}
            onDrag={onDrag ? (shown) => onDrag(next(shown)) : undefined}
            onChange={(shown) => onChange(next(shown))}
          />
        )
      })}
    </div>
  )
}

function Bar({
  label,
  hint,
  value,
  used,
  end,
  blocks,
  step,
  whole,
  stopped,
  text,
  none,
  least = 0,
  onDrag,
  onChange,
}: {
  label: string
  hint?: string
  value: number
  used?: number
  end: number
  blocks: number
  step: number
  whole: boolean
  stopped?: boolean
  text: (value: number) => string
  none: string
  /** The lowest it goes. A size has one, a limit does not. */
  least?: number
  onDrag?: (value: number) => void
  onChange: (value: number) => void
}) {
  const { t } = useTranslation()
  const [held, setHeld] = useState<number | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const latest = useRef<number | null>(null)
  const shown = held ?? value

  const letGo = () => {
    const next = latest.current
    latest.current = null
    setHeld(null)
    if (next !== null && next !== value) onChange(next)
  }
  // With something used up, the fill is what is gone and the plain blocks are
  // what is left before the limit. Without it, the fill is the limit itself.
  const watching = used !== undefined && held === null && value > 0
  const scale = Math.max(end, watching ? value : 0)
  const filled = ((watching ? used : shown) / scale) * blocks
  const allowed = watching ? Math.ceil((value / scale) * blocks) : blocks

  return (
    <div title={hint}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium">{label}</span>
        <label className="flex shrink-0 cursor-text items-baseline gap-[0.3em]">
          {watching && typed === null ? (
            <span className="text-[13.5px] text-muted-foreground tabular-nums">
              {t('botsPage.guards.usedOf', { used: text(used) })}
            </span>
          ) : null}
          <input
            aria-label={label}
            inputMode="decimal"
            autoComplete="off"
            value={typed ?? (shown > 0 ? text(shown) : '')}
            placeholder={none}
            onFocus={(event) => {
              setTyped(shown > 0 ? String(shown) : '')
              const el = event.currentTarget
              requestAnimationFrame(() => el.select())
            }}
            onChange={(event) => setTyped(event.target.value)}
            onBlur={() => {
              if (typed === null) return
              const next = readLimit(typed, whole)
              setTyped(null)
              if (next !== null && next !== value && next >= least)
                onChange(next)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
              if (event.key === 'Escape') {
                event.stopPropagation()
                setTyped(null)
                const el = event.currentTarget
                requestAnimationFrame(() => el.blur())
              }
            }}
            className={cn(
              '[field-sizing:content] max-w-32 min-w-[1ch] rounded-pick bg-transparent text-right outline-hidden focus-visible:bg-key focus-visible:px-1.5',
              shown > 0 || typed !== null
                ? 'font-display text-lg leading-none font-semibold tracking-[-0.03em] tabular-nums'
                : 'text-[13.5px] placeholder:text-muted-foreground',
            )}
          />
        </label>
      </div>
      <div className="relative mt-1.5 flex h-6 gap-[3px] rounded-[6px] select-none has-focus-visible:ring-2 has-focus-visible:ring-foreground has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card">
        {Array.from({ length: blocks }, (_, i) => (
          <i
            key={i}
            aria-hidden
            className={cn(
              'relative flex-1 overflow-hidden rounded-[6px] bg-raised transition-opacity',
              i >= allowed && 'opacity-35',
            )}
          >
            <span
              className={cn(
                'absolute inset-y-0 left-0 transition-[width] duration-100',
                stopped ? 'bg-solid' : 'bg-(--section-bots)',
              )}
              style={{
                width: `${Math.max(0, Math.min(1, filled - i)) * 100}%`,
              }}
            />
          </i>
        ))}
        <input
          type="range"
          aria-label={label}
          aria-valuetext={shown > 0 ? text(shown) : none}
          min={least}
          max={end}
          step={step}
          value={Math.min(end, shown)}
          onChange={(event) => {
            const next = Number(event.target.value)
            latest.current = next
            setHeld(next)
            onDrag?.(next)
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyUp={letGo}
          onBlur={letGo}
          className="absolute inset-0 m-0 size-full cursor-ew-resize touch-pan-y opacity-0"
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Size
// ---------------------------------------------------------------------------

export const SIZING_KINDS = [
  'percent-equity',
  'fixed-quote',
  'fixed-base',
] as const satisfies ReadonlyArray<BotSizing['kind']>

/**
 * Where a kind starts. Changing the kind starts over from its own number:
 * carrying "0.1" from a share of equity into units of BTC would be a
 * different bet by orders of magnitude.
 */
export const SIZING_START: Record<BotSizing['kind'], number> = {
  'percent-equity': 0.1,
  'fixed-quote': 100,
  'fixed-base': 0.01,
}

export const SIZING_LABEL: Record<BotSizing['kind'], string> = {
  'percent-equity': 'botsPage.sizingPercentEquity',
  'fixed-quote': 'botsPage.sizingFixedQuote',
  'fixed-base': 'botsPage.sizingFixedBase',
}

/** The size as it is read out: "50%", "$100", "0.01 BTC". */
export function sizingText(sizing: BotSizing, pair: string): string {
  const [base, quote] = pair.split('-')
  if (sizing.kind === 'percent-equity')
    return `${Math.round(sizing.value * 10_000) / 100}%`
  return sizing.kind === 'fixed-quote'
    ? quoteMoney(sizing.value, quote ?? '', { whole: true })
    : `${sizing.value} ${base}`
}

/** The size, where it can be changed after the fact: one bar or one number. */
export function SizingBar({
  sizing,
  pair,
  onChange,
}: {
  sizing: BotSizing
  pair: string
  onChange: (sizing: BotSizing) => void
}) {
  const { t } = useTranslation()
  const [base, quote] = pair.split('-')
  const percent = sizing.kind === 'percent-equity'
  return (
    <div>
      <Segments
        label={t('botsPage.sizingKind')}
        value={sizing.kind}
        options={SIZING_KINDS.map((kind) => ({
          value: kind,
          label:
            kind === 'percent-equity'
              ? '%'
              : kind === 'fixed-quote'
                ? (quote ?? '')
                : base,
        }))}
        onChange={(kind) => onChange({ kind, value: SIZING_START[kind] })}
        className="mb-3"
      />
      {percent ? (
        <Bar
          label={t(SIZING_LABEL[sizing.kind])}
          hint={t('botsPage.sizingHint')}
          value={Math.round(sizing.value * 10_000) / 100}
          end={100}
          blocks={10}
          step={1}
          least={1}
          whole={false}
          text={(value) => `${value}%`}
          none=""
          onChange={(value) =>
            onChange({ kind: sizing.kind, value: Math.min(100, value) / 100 })
          }
        />
      ) : (
        <SizeNumber sizing={sizing} pair={pair} onChange={onChange} />
      )}
    </div>
  )
}

/** A fixed size has no natural end, so it is a number to type and no bar. */
function SizeNumber({
  sizing,
  pair,
  onChange,
}: {
  sizing: BotSizing
  pair: string
  onChange: (sizing: BotSizing) => void
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState<string | null>(null)
  const [base, quote] = pair.split('-')
  const label = t(SIZING_LABEL[sizing.kind])
  return (
    <label
      title={t('botsPage.sizingHint')}
      className="flex cursor-text items-baseline justify-between gap-3"
    >
      <span className="min-w-0 truncate text-sm font-medium">{label}</span>
      <span className="flex items-baseline gap-1.5 font-display text-lg leading-none font-semibold tracking-[-0.03em]">
        <input
          aria-label={label}
          inputMode="decimal"
          autoComplete="off"
          value={typed ?? String(sizing.value)}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={() => {
            const next = typed === null ? null : readSize(typed)
            setTyped(null)
            if (next !== null) onChange({ kind: sizing.kind, value: next })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
          className="[field-sizing:content] max-w-32 min-w-[1ch] rounded-pick bg-transparent text-right tabular-nums outline-hidden focus-visible:bg-key focus-visible:px-1.5"
        />
        <span className="text-[13.5px] font-medium tracking-normal text-muted-foreground">
          {sizing.kind === 'fixed-quote' ? quote : base}
        </span>
      </span>
    </label>
  )
}

/** A typed size, or null when it is not one. There is no size of nothing. */
export function readSize(text: string): number | null {
  const value = Number(text.trim().replace(',', '.').replace(/%$/, '').trim())
  return Number.isFinite(value) && value > 0 ? value : null
}
