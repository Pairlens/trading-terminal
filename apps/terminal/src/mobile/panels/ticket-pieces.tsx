// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pieces of the phone's order ticket.
 *
 * Same idea as the desk's (`components/terminal/ticket/ticket-parts.tsx`), in
 * thumb sizes: the amount is the biggest thing on the sheet, everything you
 * press is 44px or more, and what you can only read is small and quiet.
 */
import { useId, useState } from 'react'
import { Repeat2 } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { PRESS } from '../primitives/press'
import { priceEms } from '../lib/price-width'
import type { CSSProperties, ReactNode } from 'react'
import { sideStyle } from '@/components/terminal/ticket/ticket-parts'
import { haptic } from '@/lib/haptics'

const FIELD_RING =
  'has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring'

/** Buy or sell. The chosen one wears the money colour, or cream on paper. */
export function SideButtons({
  side,
  paper,
  buyLabel,
  sellLabel,
  onPick,
}: {
  side: 'buy' | 'sell'
  paper: boolean
  buyLabel: string
  sellLabel: string
  onPick: (side: 'buy' | 'sell') => void
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['buy', 'sell'] as const).map((value) => {
        const on = value === side
        return (
          <button
            aria-pressed={on}
            className={cn(
              'pl-press flex h-[54px] min-w-0 items-center justify-center rounded-board px-3 font-display text-[19px] leading-none font-semibold tracking-[-0.02em]',
              !on && 'bg-well text-quiet',
            )}
            key={value}
            onClick={() => onPick(value)}
            style={on ? sideStyle(value, paper) : undefined}
            type="button"
            {...PRESS}
          >
            <span className="truncate">
              {value === 'buy' ? buyLabel : sellLabel}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** One order type. */
export function SegmentButton({
  active,
  disabled,
  label,
  onPress,
}: {
  active: boolean
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        'pl-press h-11 shrink-0 rounded-xl px-4 text-base font-medium whitespace-nowrap',
        active ? 'bg-raised text-foreground' : 'text-quiet',
        disabled && 'opacity-40',
      )}
      disabled={disabled}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      {label}
    </button>
  )
}

/**
 * Thousands separators for a resting field value, without touching what is
 * stored: the store keeps the raw parseable string and the field formats a
 * copy, so `Number(limitPrice)` is never a `NaN` from a comma.
 */
function formatFieldValue(raw: string, locale: string): string {
  const n = Number(raw)
  if (raw === '' || !Number.isFinite(n)) return raw
  const decimals = Math.min(8, (raw.split('.')[1] ?? '').length)
  return n.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function NumberInput({
  value,
  onChange,
  locale,
  className,
  style,
  ...props
}: {
  value: string
  onChange: (value: string) => void
  locale: string
  className?: string
  style?: (shown: string) => CSSProperties
  'aria-label': string
  'aria-invalid'?: boolean
}) {
  const [focused, setFocused] = useState(false)
  const shown = focused ? value : formatFieldValue(value, locale)
  return (
    <input
      autoComplete="off"
      className={cn(
        'w-full min-w-0 border-0 bg-transparent p-0 font-display font-semibold tabular-nums outline-none placeholder:text-quiet/60',
        className,
      )}
      inputMode="decimal"
      onBlur={() => setFocused(false)}
      onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
      onFocus={() => setFocused(true)}
      placeholder="0"
      style={style?.(shown)}
      type="text"
      value={shown}
      {...props}
    />
  )
}

/** The price an order waits at, beside the type that asks for one. */
export function PriceField({
  label,
  value,
  onChange,
  unit,
  locale,
  invalid = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  /** Only where it is not the money the pair already names. */
  unit?: string
  locale: string
  invalid?: boolean
}) {
  return (
    <label
      className={cn(
        'ml-1 flex h-11 min-w-[136px] flex-1 items-center gap-1.5 rounded-xl bg-well px-3',
        FIELD_RING,
        invalid && 'ring-2 ring-destructive',
      )}
    >
      <NumberInput
        aria-invalid={invalid || undefined}
        aria-label={label}
        className="text-right text-[19px] tracking-[-0.03em]"
        locale={locale}
        onChange={onChange}
        value={value}
      />
      {unit ? (
        <span className="shrink-0 text-base text-quiet">{unit}</span>
      ) : null}
    </label>
  )
}

/** The amount, as big as its digits let it be. */
export function AmountField({
  label,
  available,
  value,
  onChange,
  locale,
  unit,
  onToggleUnit,
  toggleLabel,
  below,
  trouble = false,
}: {
  label: string
  available?: string
  value: string
  onChange: (value: string) => void
  locale: string
  unit?: string
  onToggleUnit?: () => void
  toggleLabel?: string
  /** The same amount said the other way. */
  below: ReactNode
  /** What stands below says why this amount is not an order. */
  trouble?: boolean
}) {
  const chip =
    'flex h-11 max-w-[42%] shrink-0 items-center gap-2 rounded-xl bg-raised px-[13px] text-base font-semibold'
  return (
    <label
      className={cn(
        'block cursor-text rounded-2xl bg-well px-4 py-3.5',
        FIELD_RING,
      )}
    >
      <span className="flex items-baseline justify-between gap-3 text-sm text-quiet">
        <span className="shrink-0">{label}</span>
        {available ? (
          <span className="min-w-0 truncate tabular-nums">{available}</span>
        ) : null}
      </span>
      <span className="flex items-center gap-2.5">
        <span className="pl-amount min-w-0 flex-1">
          <NumberInput
            aria-label={label}
            locale={locale}
            onChange={onChange}
            style={(shown) =>
              ({ '--ems': priceEms(shown || '0') }) as CSSProperties
            }
            value={value}
          />
        </span>
        {unit && onToggleUnit ? (
          <button
            aria-label={toggleLabel}
            className={cn(chip, 'pl-press')}
            {...PRESS}
            onClick={(event) => {
              // The field is a <label>, so a click anywhere inside it focuses
              // the input: switching BTC to USDT would open the keyboard as a
              // side effect. Suppressing the label's default keeps the two
              // gestures separate.
              event.preventDefault()
              onToggleUnit()
            }}
            type="button"
          >
            <span className="truncate">{unit}</span>
            <Repeat2 aria-hidden className="size-[15px] shrink-0" />
          </button>
        ) : unit ? (
          <span className={chip}>
            <span className="truncate">{unit}</span>
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          'block min-h-[18px] truncate text-sm leading-[1.3]',
          trouble ? 'text-caution' : 'font-mono text-quiet',
        )}
      >
        {below}
      </span>
    </label>
  )
}

/** Quick values under the amount, sharing the width. */
export function QuickKeys<T extends string | number>({
  label,
  items,
}: {
  label: string
  items: Array<{
    key: T
    text: string
    on?: boolean
    disabled?: boolean
    onPress: () => void
  }>
}) {
  return (
    <div
      aria-label={label}
      className="grid gap-2"
      role="group"
      style={{
        gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
      }}
    >
      {items.map((item) => (
        <button
          aria-pressed={item.on}
          className={cn(
            'pl-press h-11 truncate rounded-xl px-1 font-mono text-[15px] font-medium tabular-nums',
            item.on ? 'bg-raised text-foreground' : 'bg-well text-quiet',
            item.disabled && 'opacity-40',
          )}
          disabled={item.disabled}
          key={item.key}
          onClick={() => {
            haptic('selection')
            item.onPress()
          }}
          type="button"
          {...PRESS}
        >
          {item.text}
        </button>
      ))}
    </div>
  )
}

/** Yes or no about the order, with what it means underneath. */
export function TicketToggle({
  label,
  hint,
  on,
  onChange,
}: {
  label: string
  hint: string
  on: boolean
  onChange: (on: boolean) => void
}) {
  const hintId = useId()
  return (
    <div className="flex items-start gap-3">
      <button
        aria-checked={on}
        aria-describedby={hintId}
        aria-label={label}
        className={cn(
          'pl-hit-44 relative mt-0.5 h-[26px] w-11 shrink-0 rounded-full transition-colors duration-200',
          on ? 'bg-primary' : 'bg-raised',
        )}
        onClick={() => {
          haptic('selection')
          onChange(!on)
        }}
        role="switch"
        type="button"
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-[3px] left-[3px] size-5 rounded-full transition-transform duration-200 ease-knob motion-reduce:transition-none',
            on ? 'translate-x-[18px] bg-primary-foreground' : 'bg-foreground',
          )}
        />
      </button>
      <div className="min-w-0">
        <p className="text-base leading-[30px] font-medium">{label}</p>
        <p className="text-[13px] leading-snug text-quiet" id={hintId}>
          {hint}
        </p>
      </div>
    </div>
  )
}

/** Where a leveraged position would be closed, and how far that is. */
export function LiquidationMeter({
  label,
  figure,
  sentence,
  room,
}: {
  label: string
  figure: string
  sentence: string
  /** How far the price can go, as a share of itself. */
  room: number
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm text-quiet">{label}</h3>
        <b className="font-display text-2xl leading-none font-semibold tracking-[-0.045em] tabular-nums">
          {figure}
        </b>
      </div>
      {/* The root, so that 100x and 50x still look different. */}
      <div
        aria-hidden
        className="mt-[9px] mb-2 flex h-3.5 gap-1 overflow-hidden rounded-[5px]"
      >
        <span
          className="rounded-[5px] bg-foreground transition-[width] duration-300 ease-settle motion-reduce:transition-none"
          style={{ width: `${Math.min(1, Math.sqrt(room)) * 100}%` }}
        />
        <span className="flex-1 rounded-[5px] bg-down-fill" />
      </div>
      <p className="text-sm leading-snug text-quiet">{sentence}</p>
    </section>
  )
}
