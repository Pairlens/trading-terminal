// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pieces an order ticket is made of.
 *
 * A ticket has one loud thing, the button that spends money, and one number
 * worth reading from across the desk, the amount. Everything else is quiet and
 * sits on a well. These pieces keep the four tickets (spot, perp, prediction,
 * swap) and the phone's drawing the same way.
 */
import { Repeat2, X } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import type { ReactNode, Ref } from 'react'
import { ShortcutHint } from '@/components/shortcut-hints'
import { tradeButtonInk } from '@/lib/trade-button-ink'

export type TicketSide = 'buy' | 'sell'

/** The colour a chosen side wears. Paper is cream: no money moves. */
export function sideStyle(side: TicketSide, paper: boolean) {
  if (paper) {
    return {
      backgroundColor: 'var(--solid)',
      color: 'var(--solid-foreground)',
    }
  }
  const token = side === 'buy' ? '--up' : '--down'
  return { backgroundColor: `var(${token})`, color: tradeButtonInk(token) }
}

export function SideKeys({
  side,
  onChange,
  buyLabel,
  sellLabel,
  paper = false,
  orderKeys,
  className,
}: {
  side: TicketSide
  onChange: (side: TicketSide) => void
  buyLabel: string
  sellLabel: string
  paper?: boolean
  /**
   * The keys that send an order from here. Once they do they stay in sight,
   * where they fit: an order from a key should not come as a surprise.
   */
  orderKeys?: { buy: string; sell: string; on: boolean }
  className?: string
}) {
  return (
    <div className={cn('grid grid-cols-2 gap-1.5', className)}>
      {(['buy', 'sell'] as const).map((value) => {
        const on = side === value
        const cap = orderKeys?.on ? orderKeys[value] : ''
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(value)}
            style={on ? sideStyle(value, paper) : undefined}
            className={cn(
              'flex h-9 min-w-0 cursor-pointer items-center justify-center gap-x-1.5 rounded-chip px-2 text-sm font-semibold transition-[transform,background-color,color] duration-150 active:translate-y-[3px] motion-reduce:active:translate-y-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
              !on && 'bg-well text-muted-foreground hover:text-foreground',
              // Where both do not fit, the key goes to a second line that
              // nobody sees: the word is what the button is for.
              cap && 'flex-wrap content-start overflow-hidden px-1.5',
            )}
          >
            <span className={cn('truncate', cap && 'leading-9')}>
              {value === 'buy' ? buyLabel : sellLabel}
            </span>
            {cap ? (
              <span className="flex h-9 shrink-0 items-center">
                <Kbd>{cap}</Kbd>
              </span>
            ) : (
              <ShortcutHint keys={orderKeys?.[value] ?? ''} />
            )}
          </button>
        )
      })}
    </div>
  )
}

/** A row of quick values that shares the ticket's width. */
export function QuickRow<T extends string | number>({
  values,
  active,
  onPick,
  render,
  trailing,
  label,
  keys,
}: {
  values: ReadonlyArray<T>
  active: (value: T) => boolean
  onPick: (value: T) => void
  render: (value: T) => ReactNode
  trailing?: ReactNode
  label?: string
  /** The key of each, in the same order. */
  keys?: ReadonlyArray<string>
}) {
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      {values.map((value, i) => (
        <QuickPick key={value} on={active(value)} onClick={() => onPick(value)}>
          {render(value)}
          <ShortcutHint keys={keys?.[i] ?? ''} />
        </QuickPick>
      ))}
      {trailing}
    </div>
  )
}

export function QuickPick({
  on,
  onClick,
  disabled,
  children,
  className,
}: {
  on: boolean
  onClick: () => void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-pick font-mono text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50',
        on
          ? 'bg-raised text-foreground'
          : 'bg-well text-muted-foreground hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

/** Big numbers shrink rather than hide their last digits. */
function amountSize(value: string): string {
  if (value.length > 13) return 'text-[20px]'
  if (value.length > 9) return 'text-[26px]'
  return 'text-[36px]'
}

const BARE_NUMBER =
  'w-full min-w-0 flex-1 border-0 bg-transparent p-0 font-display font-semibold tabular-nums outline-hidden [appearance:textfield] placeholder:text-muted-foreground/60 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

const WELL =
  'block rounded-[12px] bg-well transition-shadow has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring has-[input:focus-visible]:ring-inset'

export function AmountWell({
  label,
  available,
  value,
  onChange,
  unit,
  onToggleUnit,
  toggleLabel,
  prefix,
  below,
  inputRef,
}: {
  label: string
  available?: string
  value: string
  onChange: (value: string) => void
  unit: string
  /** Present only where the amount can be said in either leg. */
  onToggleUnit?: () => void
  toggleLabel?: string
  prefix?: string
  /** The same amount said the other way: what it buys, or what it costs. */
  below?: ReactNode
  inputRef?: Ref<HTMLInputElement>
}) {
  const unitChip =
    'inline-flex h-7 max-w-[45%] shrink-0 items-center gap-1.5 rounded-pick bg-raised px-2 text-[13px] font-semibold'
  return (
    <label className={cn(WELL, 'cursor-text px-3 pt-[9px] pb-2.5')}>
      <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className="shrink-0">{label}</span>
        {available && (
          <span className="min-w-0 truncate tabular-nums">{available}</span>
        )}
      </span>
      <span className="mt-0.5 mb-px flex h-[42px] items-center gap-2">
        {prefix && (
          <span className="font-display text-[26px] font-semibold text-muted-foreground">
            {prefix}
          </span>
        )}
        <input
          ref={inputRef}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          placeholder="0"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            BARE_NUMBER,
            'h-full tracking-[-0.04em]',
            amountSize(value),
          )}
        />
        {onToggleUnit ? (
          <button
            type="button"
            aria-label={toggleLabel}
            title={toggleLabel}
            // Inside the label, so the press must not land on the field too.
            onClick={(e) => {
              e.preventDefault()
              onToggleUnit()
            }}
            className={cn(
              unitChip,
              'cursor-pointer transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
            )}
          >
            <span className="truncate">{unit}</span>
            <Repeat2 className="size-[13px] shrink-0" />
          </button>
        ) : (
          <span className={unitChip}>
            <span className="truncate">{unit}</span>
          </span>
        )}
      </span>
      <span className="block h-4 truncate font-mono text-xs leading-4 text-muted-foreground tabular-nums">
        {below}
      </span>
    </label>
  )
}

export function PriceWell({
  label,
  value,
  placeholder,
  unit,
  invalid = false,
  drawn = false,
  tone,
  drop,
  wellRef,
  onChange,
}: {
  label: string
  value: string
  placeholder: string
  unit?: string
  invalid?: boolean
  /** It came from a drawing on the chart, and nobody has changed it since. */
  drawn?: boolean
  tone?: 'up' | 'down'
  /** For a price the order can do without. */
  drop?: { label: string; onPress: () => void }
  wellRef?: Ref<HTMLLabelElement>
  onChange: (value: string) => void
}) {
  return (
    <label
      ref={wellRef}
      className={cn(
        WELL,
        'flex h-11 cursor-text items-center gap-2 px-3 text-xs text-muted-foreground',
        drawn && 'ring-[1.5px] ring-foreground ring-inset',
        invalid && 'ring-2 ring-destructive',
      )}
    >
      <span className="shrink-0">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          BARE_NUMBER,
          'h-full text-right text-[19px] tracking-[-0.03em]',
          tone === 'up'
            ? 'text-up-text'
            : tone === 'down'
              ? 'text-down-text'
              : 'text-foreground',
        )}
      />
      {unit && <span className="max-w-[30%] shrink-0 truncate">{unit}</span>}
      {drop && (
        <button
          type="button"
          aria-label={drop.label}
          title={drop.label}
          // Inside the label, so the press must not land on the field too.
          onClick={(event) => {
            event.preventDefault()
            drop.onPress()
          }}
          className="-mr-1.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-pick hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <X className="size-3.5" />
        </button>
      )}
    </label>
  )
}

/** One line of the ticket's small print: a quiet name, a mono value. */
export function TicketRow({
  label,
  children,
  tone,
}: {
  label: ReactNode
  children: ReactNode
  tone?: 'up' | 'down'
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs leading-[1.45]">
      <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'shrink-0 font-mono font-medium tabular-nums',
          tone === 'up' && 'text-up-text',
          tone === 'down' && 'text-down-text',
        )}
      >
        {children}
      </dd>
    </div>
  )
}

/** How much of something an order takes, as a line and as a figure. */
export function UseBar({
  label,
  value,
  share,
}: {
  label: string
  value: string
  /** 0 to 1. */
  share: number
}) {
  const filled = Math.max(0, Math.min(1, share)) * 100
  return (
    <div className="grid gap-1.5 text-xs">
      <div className="flex items-baseline justify-between gap-3 text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono font-medium text-foreground tabular-nums">
          {value}
        </span>
      </div>
      <span className="block h-1 overflow-hidden rounded-full bg-raised">
        <span
          className="block h-full rounded-full bg-foreground transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${filled}%` }}
        />
      </span>
    </div>
  )
}

/**
 * The order the user's own limit stopped.
 *
 * Cream, because no money moves. The first button puts the most the limit
 * allows in the amount field and says how much that is. It never places the
 * order: the reader still has to press the button they came for.
 */
export function StoppedSlip({
  title,
  body,
  lowerLabel,
  onLower,
  settingsLabel,
  onSettings,
}: {
  title: string
  body: string
  lowerLabel?: string
  onLower?: () => void
  settingsLabel: string
  onSettings: () => void
}) {
  return (
    <Slip title={title} body={body}>
      {lowerLabel && onLower && (
        <SlipButton onClick={onLower}>{lowerLabel}</SlipButton>
      )}
      <SlipButton quiet={Boolean(lowerLabel)} onClick={onSettings}>
        {settingsLabel}
      </SlipButton>
    </Slip>
  )
}

/** Cream paper where the button would be: why it is not there, and what helps. */
export function Slip({
  title,
  body,
  children,
}: {
  title: string
  body: string
  children: ReactNode
}) {
  return (
    <div
      role="alert"
      className="rounded-[12px] bg-solid px-3.5 pt-3.5 pb-3 text-solid-foreground"
    >
      <h3 className="font-display text-[21px] leading-[1.08] font-semibold tracking-[-0.035em]">
        {title}
      </h3>
      <p className="mt-2 mb-3 text-[13px] leading-[1.4]">{body}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}

/** A button on cream paper: ink, or a quiet wash of it. */
export function SlipButton({
  quiet = false,
  onClick,
  onPointerDown,
  children,
}: {
  quiet?: boolean
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void
  onPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      className={cn(
        // It goes down 2 px while it is pressed. The strip above it keeps a press
        // on its top edge on the button, or letting go would land next to it.
        'relative inline-flex h-9 cursor-pointer items-center justify-center rounded-chip px-3.5 text-[13px] font-semibold whitespace-nowrap transition-transform before:absolute before:inset-x-0 before:bottom-full before:h-0.5 active:translate-y-0.5 focus-visible:ring-2 focus-visible:ring-solid-foreground focus-visible:outline-hidden',
        quiet ? 'bg-solid-foreground/12' : 'bg-solid-foreground text-solid',
      )}
    >
      {children}
    </button>
  )
}
