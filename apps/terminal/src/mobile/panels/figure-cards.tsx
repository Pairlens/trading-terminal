// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Two numbers about today, each the door to its own screen.
 *
 * The P&L is the risk store's `dailyPnl`, the same number the guardrails lock
 * against, so the card and the reason an order was refused can never disagree.
 * It is a PERCENT: the app never computes the money, so the card does not
 * claim to know it. The counts come from the balances store rather than from
 * `usePortfolioValue`, which opens a ticker per held asset for two integers.
 */
import { memo, useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { moodKey, useFearGreed } from '../lib/fear-greed'
import { openFrom } from '../lib/open-from'
import { useMobileActions } from '../mobile-focus-context'
import { PRESS } from '../primitives/press'
import type { ReactNode } from 'react'
import type { MobileOverlay } from '../mobile-focus-context'
import { useRiskConfigStore } from '@/stores/risk-config-store'
import {
  getBalances,
  ownedBalances,
  subscribeBalances,
} from '@/stores/balances-store'

const STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

function FigureCard({
  label,
  figure,
  tone,
  below,
  overlay,
  children,
}: {
  label: string
  figure: string
  tone?: string
  below: string
  overlay: MobileOverlay
  children?: ReactNode
}) {
  const { pushOverlay } = useMobileActions()
  return (
    <button
      className="pl-press-row flex min-w-0 flex-col rounded-2xl bg-card px-[15px] py-3.5 text-left"
      data-rise
      onClick={(event) => {
        openFrom(event.currentTarget)
        pushOverlay(overlay)
      }}
      type="button"
      {...PRESS}
    >
      <span className="w-full truncate text-sm text-quiet">{label}</span>
      <span
        className={cn(
          'mt-1.5 mb-1 block font-display text-[40px] leading-none font-semibold tracking-[-0.05em] tabular-nums',
          tone,
        )}
      >
        {figure}
      </span>
      <span className="text-[13px] leading-snug text-quiet">{below}</span>
      {children}
    </button>
  )
}

export const PnlCard = memo(function PnlCard() {
  const { t, i18n } = useTranslation()
  const pnl = useRiskConfigStore((s) => s.dailyPnl)
  const allBalances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )
  const balances = useMemo(() => ownedBalances(allBalances), [allBalances])
  const venues = new Set(balances.map((b) => b.market)).size
  const figure = `${pnl > 0 ? '+' : ''}${pnl.toLocaleString(i18n.language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`
  return (
    <FigureCard
      below={
        balances.length === 0
          ? t('mobile.panels.noPositions')
          : `${t('mobile.panels.positionsCount', { count: balances.length })}, ${t('mobile.panels.venuesCount', { count: venues })}`
      }
      figure={figure}
      label={t('mobile.panels.pnlToday')}
      overlay={{ kind: 'pnl' }}
      tone={pnl === 0 ? undefined : pnl > 0 ? 'text-up' : 'text-down'}
    />
  )
})

export const FearGreedCard = memo(function FearGreedCard() {
  const { t } = useTranslation()
  const { data, isLoading } = useFearGreed()
  const value = data?.latest.value ?? null
  return (
    <FigureCard
      below={
        value === null
          ? t(isLoading ? 'common.loading' : 'fearGreed.noData')
          : t(moodKey(value))
      }
      figure={value === null ? '--' : String(value)}
      label={t('fearGreed.title')}
      overlay={{ kind: 'fearGreed' }}
    >
      <span aria-hidden className="mt-2.5 flex h-1.5 w-full gap-[3px]">
        {STEPS.map((step) => (
          <span
            className={cn(
              'flex-1 rounded-[3px]',
              value !== null &&
                Math.min(9, Math.max(0, Math.ceil(value / 10) - 1)) === step
                ? 'bg-foreground'
                : 'bg-raised',
            )}
            key={step}
          />
        ))}
      </span>
    </FigureCard>
  )
})
