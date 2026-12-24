// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A number you drag. The whole tile is the handle: grab it anywhere and the
 * number moves by its own steps. Press it to type instead, or use the arrow
 * keys.
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { ScrubOptions } from '@/components/chrome/use-scrub'
import { useScrub } from '@/components/chrome/use-scrub'

export const SCRUB_TILE =
  'relative block min-w-0 overflow-hidden rounded-[13px] bg-well px-3.5 pt-3 pb-[13px] text-left transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-foreground has-focus-visible:ring-2 has-focus-visible:ring-foreground'
export const SCRUB_NAME =
  'block truncate text-[12.5px] leading-tight text-muted-foreground'

export type ScrubTileProps = Omit<ScrubOptions, 'pixels' | 'axis'> & {
  small?: boolean
  className?: string
}

export function ScrubTile({
  small = false,
  className,
  ...scrub
}: ScrubTileProps) {
  const { t } = useTranslation()
  const { label, value, min, max, text, fixed } = scrub
  const { typing, handle, field } = useScrub(scrub)

  // Where the bar ends. A script that names no limit gets one that leaves
  // room on both sides of where it stands.
  const low = min ?? Math.min(0, value)
  const high = Math.max(max ?? (value || 1) * 4, value)
  const share = high > low ? ((value - low) / (high - low)) * 100 : 0

  const big = cn(
    'mt-[3px] block w-full truncate bg-transparent font-display font-bold tracking-[-0.055em] tabular-nums',
    small ? 'text-[28px]' : text.length > 6 ? 'text-[28px]' : 'text-[38px]',
  )
  return (
    <div
      {...handle}
      title={fixed ? undefined : t('indicatorsPage.dragToChange')}
      className={cn(
        SCRUB_TILE,
        'touch-pan-y select-none',
        fixed ? 'cursor-default' : 'cursor-ew-resize hover:bg-raised',
        className,
      )}
    >
      <span className={SCRUB_NAME}>{label}</span>
      {typing ? (
        <input {...field} className={cn(big, 'leading-none outline-hidden')} />
      ) : (
        <b className={cn(big, 'leading-none')}>{text}</b>
      )}
      <span className="mt-[9px] block h-[7px] overflow-hidden rounded-[4px] bg-key">
        <span
          className="block h-full rounded-[4px] bg-(--section-indicators)"
          style={{ width: `${Math.max(0, Math.min(100, share))}%` }}
        />
      </span>
    </div>
  )
}
