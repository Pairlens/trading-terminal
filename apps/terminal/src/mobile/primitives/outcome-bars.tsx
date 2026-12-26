// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The answers to one question, each as long as it is likely. */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { PRESS } from './press'
import { formatProbability, nameFitsBar } from '@/lib/predictions/odds-lines'

export type OutcomeBarItem = {
  key: string
  label: string
  /** 0 to 1, or null where the venue has no price. */
  price: number | null
  onPress: () => void
}

/** The bar of a sure thing: the percent beside it needs the rest. */
const LONGEST = 76
/** The bars' box on a 402px screen, near enough to decide where a name goes. */
const BOX = 340

export function OutcomeBars({ items }: { items: Array<OutcomeBarItem> }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-[5px]">
      {items.map(({ key, label, price, onPress }, i) => {
        const width = Math.max(2.4, (price ?? 0) * LONGEST)
        // On the favourite's solid bar a name is ink, so it has to fit inside.
        const beside = i === 0 && !nameFitsBar(label, (width / 100) * BOX)
        const chance = price === null ? '--' : formatProbability(price)
        return (
          <button
            aria-label={t('mobile.predictions.outcomeAria', {
              name: label,
              chance,
            })}
            className="pl-press-row relative flex h-[42px] w-full items-center justify-between gap-3 pl-3.5 text-left"
            key={key}
            onClick={onPress}
            type="button"
            {...PRESS}
          >
            <i
              aria-hidden
              className={cn(
                'absolute inset-y-0 left-0 rounded-[11px] transition-[width] duration-500 ease-settle motion-reduce:transition-none',
                i === 0
                  ? 'bg-asset-prediction'
                  : 'bg-[color-mix(in_oklab,var(--asset-prediction)_34%,var(--well))]',
              )}
              style={{ width: `${width.toFixed(1)}%` }}
            />
            <span
              className={cn(
                'relative min-w-0 truncate text-[15.5px] font-semibold',
                i === 0 && !beside && 'text-ink',
              )}
              style={
                beside ? { marginLeft: `${width.toFixed(1)}%` } : undefined
              }
            >
              {label}
            </span>
            <span className="relative shrink-0 font-display text-[19px] leading-none font-semibold tracking-[-0.04em] tabular-nums">
              {chance}
            </span>
          </button>
        )
      })}
    </div>
  )
}
