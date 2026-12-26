// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pieces every phone screen is made of.
 *
 * Sizes are for a thumb: anything you press is 44px or more, and the words
 * grow with it (16px on a pick, 17px in a row). The look is the board's: a
 * well holds what you type in, a raised chip is what you picked, and one big
 * title says where you are.
 */
import { memo } from 'react'
import { ChevronRight } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { PRESS } from './press'
import type { ComponentProps, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'

/** The one title of a screen. `text-balance` never fits here: it is one line. */
export const SCREEN_TITLE =
  'font-display text-[40px] leading-none font-bold tracking-[-0.055em]'

/** A block on a longer screen. */
export const BLOCK_TITLE =
  'font-display text-2xl leading-tight font-semibold tracking-[-0.045em]'

/** A square key with nothing but an icon on it. */
export const IconButton = memo(function IconButton({
  icon: Icon,
  label,
  className,
  ...props
}: { icon: LucideIcon; label: string } & Omit<
  ComponentProps<'button'>,
  'children'
>) {
  return (
    <button
      aria-label={label}
      className={cn(
        'pl-press flex size-11 shrink-0 items-center justify-center rounded-xl bg-well text-foreground',
        className,
      )}
      type="button"
      {...PRESS}
      {...props}
    >
      <Icon className="size-5" />
    </button>
  )
})

export type PickItem<T extends string> = {
  id: T
  label: ReactNode
  icon?: LucideIcon
}

/** One of a few, in a row your thumb can push along when it runs out of room. */
export function Picks<T extends string>({
  items,
  value,
  onPick,
  label,
  className,
}: {
  items: Array<PickItem<T>>
  value: T | null | undefined
  onPick: (id: T) => void
  /** What the row chooses, for a screen reader. */
  label: string
  className?: string
}) {
  return (
    <div
      aria-label={label}
      className={cn(
        'flex gap-0.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
      role="group"
    >
      {items.map(({ id, label: text, icon: Icon }) => (
        <button
          aria-pressed={id === value}
          className={cn(
            'pl-press flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-base font-medium whitespace-nowrap',
            id === value ? 'bg-raised text-foreground' : 'text-quiet',
          )}
          key={id}
          onClick={() => onPick(id)}
          type="button"
          {...PRESS}
        >
          {Icon ? <Icon className="size-[18px]" /> : null}
          {text}
        </button>
      ))}
    </div>
  )
}

/** The wide key at the end of a screen. Never for an order: that one slides. */
export function BigButton({
  tone = 'well',
  className,
  ...props
}: { tone?: 'solid' | 'well' | 'primary' } & ComponentProps<'button'>) {
  return (
    <button
      className={cn(
        'pl-press flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl px-5 font-display text-lg leading-none font-semibold tracking-[-0.02em] disabled:opacity-45',
        tone === 'solid' && 'bg-solid text-solid-foreground',
        tone === 'primary' && 'bg-primary text-primary-foreground',
        tone === 'well' && 'bg-well text-foreground',
        className,
      )}
      type="button"
      {...PRESS}
      {...props}
    />
  )
}

/** The class of a market as its own small icon in its own colour. */
export function ClassMark({
  cls,
  name,
  className,
}: {
  cls: InstrumentClass
  /** Read out when nothing beside the icon says it. */
  name?: string
  className?: string
}) {
  const Icon = assetClassIcon(cls)
  return (
    <>
      <Icon
        aria-hidden
        className={cn(
          'size-3.5 shrink-0 stroke-[2.25]',
          assetClassVisual(cls).text,
          className,
        )}
      />
      {name ? <span className="sr-only">{name}</span> : null}
    </>
  )
}

/** A block's name, and the way to all of it. */
export function BlockHead({
  title,
  more,
  onMore,
}: {
  title: string
  more?: string
  onMore?: () => void
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 className={BLOCK_TITLE}>{title}</h2>
      {more && onMore ? (
        <button
          className="pl-press-text pl-hit-44 flex shrink-0 items-center gap-0.5 pb-0.5 text-sm text-quiet"
          onClick={onMore}
          type="button"
          {...PRESS}
        >
          {more}
          <ChevronRight aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  )
}

/** Names on the left, figures on the right. */
export function Figures({
  rows,
  children,
  className,
}: {
  rows: Array<{ key: string; name: ReactNode; value: ReactNode }>
  /** A line that keeps itself up to date: its own `dt` and `dd`. */
  children?: ReactNode
  className?: string
}) {
  return (
    <dl
      className={cn(
        'grid grid-cols-[1fr_auto] gap-x-3 gap-y-[9px] text-sm',
        className,
      )}
    >
      {rows.map((row) => (
        <div className="contents" key={row.key}>
          <dt className="text-quiet">{row.name}</dt>
          <dd className="text-right font-mono font-medium tabular-nums">
            {row.value}
          </dd>
        </div>
      ))}
      {children}
    </dl>
  )
}
