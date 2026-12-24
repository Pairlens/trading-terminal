// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A row that is not a market: a setting, a venue, an account.
 *
 * It has the market row's measures, so a screen with both reads as one list.
 * There are no rules between rows. The air does it, and the row that counts
 * is lit.
 */
import { memo } from 'react'

import { cn } from '@pairlens/ui'
import { PRESS } from './press'
import type { ReactNode } from 'react'

export type MobileRowProps = {
  /** A 38px mark, or an icon. */
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  /** A word beside the title: what this row is, when that is not obvious. */
  badge?: ReactNode
  /** Lit: the current venue, the section you are in. */
  selected?: boolean
  disabled?: boolean
  onPress?: () => void
  className?: string
}

export const MobileRow = memo(function MobileRow({
  leading,
  title,
  subtitle,
  trailing,
  badge,
  selected = false,
  disabled = false,
  onPress,
  className,
}: MobileRowProps) {
  const content = (
    <>
      {leading ? (
        <span className="flex shrink-0 items-center">{leading}</span>
      ) : null}
      {/* `max-w-full` and not just `min-w-0`: the column is `items-start`, so
          its children size to content, and a long second line would push the
          whole screen sideways before `truncate` ever engaged. */}
      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px]">
        <span className="flex max-w-full min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-left font-display text-[17px] leading-tight font-semibold tracking-[-0.03em]">
            {title}
          </span>
          {badge}
        </span>
        {subtitle ? (
          <span className="max-w-full min-w-0 truncate text-left text-[13px] leading-tight text-quiet">
            {subtitle}
          </span>
        ) : null}
      </span>
      {trailing ? (
        <span className="flex shrink-0 items-center text-quiet">
          {trailing}
        </span>
      ) : null}
    </>
  )

  const shared = cn(
    '-mx-2.5 flex min-h-16 w-[calc(100%+20px)] items-center gap-3 rounded-board px-2.5 py-2 text-left',
    selected && 'bg-well',
    disabled && 'opacity-45',
    className,
  )

  if (!onPress) {
    return (
      <div
        aria-current={selected || undefined}
        aria-disabled={disabled || undefined}
        className={shared}
      >
        {content}
      </div>
    )
  }

  return (
    <button
      aria-current={selected || undefined}
      className={cn(shared, 'pl-press-row')}
      disabled={disabled}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      {content}
    </button>
  )
})
