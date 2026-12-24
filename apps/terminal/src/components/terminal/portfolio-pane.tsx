// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What you hold and how much of it is one thing.
 *
 * It reads the Accounts page's own arithmetic, so the two can never disagree:
 * every coin priced where it is held, the same coin in two accounts as one
 * line, and paper money never added to real money.
 */
import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { KeyRound, Plug, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { CSSProperties } from 'react'

import type { AccountHolding } from '@/lib/accounts/account-values'
import type { AccountsView } from '@/hooks/use-accounts'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import {
  NoticeTiles,
  PaneNotice,
  paneNoticeButton,
} from '@/components/panes/pane-notice'
import { LeadNumber } from '@/components/panes/figures'
import { useAccounts } from '@/hooks/use-accounts'
import { holdingAmount, money, moneyParts } from '@/lib/accounts/account-money'
import { accountsShown, mergeHoldings } from '@/lib/accounts/account-values'
import { usePaneWallet } from '@/lib/layout/pane-context'
import { USD_PEGGED } from '@/lib/risk/position-size'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

export function PortfolioPane() {
  const { t } = useTranslation()
  const wallet = usePaneWallet()
  const view = useAccounts()
  const accounts = useMemo(
    () => accountsShown(view.accounts, wallet?.walletId),
    [view.accounts, wallet?.walletId],
  )
  const holdings = useMemo(
    () => mergeHoldings(accounts.map((account) => account.holdings)),
    [accounts],
  )
  const total = holdings.reduce((sum, h) => sum + (h.usd ?? 0), 0)

  if (accounts.length === 0) {
    return (
      <PaneNotice
        art={
          <NoticeTiles
            a={{ fill: 'bg-cream', icon: Wallet }}
            b={{ fill: 'bg-(--section-accounts)', icon: KeyRound }}
          />
        }
        body={t('mobile.pnl.connectBody')}
        title={t('accounts.connectAccountTitle')}
      >
        <Link to="/accounts" {...paneNoticeButton()}>
          <Plug />
          {t('terminal.wallet.connectAccount')}
        </Link>
      </PaneNotice>
    )
  }

  const [whole, cents] = moneyParts(view.symbol, total * view.rate)
  return (
    <div className="@container flex h-full min-h-0 flex-col">
      {accounts[0].paper && (
        <PaneHeaderMetric>{t('accounts.paper')}</PaneHeaderMetric>
      )}
      <div className="flex shrink-0 items-end justify-between gap-3 pb-3">
        <LeadNumber className="min-w-0 pr-[0.06em] text-[clamp(30px,13cqi,48px)] tabular-nums">
          {holdings.length > 0 ? whole : '--'}
          {holdings.length > 0 && (
            <small className="text-[0.5em] text-muted-foreground">
              {cents}
            </small>
          )}
        </LeadNumber>
        <button
          type="button"
          className="h-7 shrink-0 rounded-lg bg-raised px-2.5 text-xs font-semibold transition-transform active:translate-y-px"
          onClick={() => useSettingsDialogStore.getState().open('currency')}
        >
          {view.currency}
        </button>
      </div>

      {holdings.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-6 text-center text-[13px] text-muted-foreground">
          {t('accounts.noBalances')}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {holdings.map((holding) => (
            <HoldingRow
              key={holding.currency}
              holding={holding}
              largest={(holdings[0].usd ?? 0) / (total || 1)}
              share={total > 0 ? (holding.usd ?? 0) / total : 0}
              view={view}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function HoldingRow({
  holding,
  share,
  largest,
  view,
}: {
  holding: AccountHolding
  share: number
  largest: number
  view: AccountsView
}) {
  const amount = holdingAmount(
    holding.amount,
    USD_PEGGED.has(holding.currency.toUpperCase()),
  )
  return (
    <li className="grid h-11 grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-2.5">
      <b className="truncate font-display text-[15px] font-semibold tracking-[-0.02em]">
        {holding.currency}
      </b>
      <span className="flex min-w-0 items-center gap-2 font-mono text-xs text-muted-foreground">
        {/* The coin sits at the end of its bar, so the bar starts one coin wide. */}
        <span
          className="flex h-7 w-(--bar) shrink-0 justify-end rounded-full bg-raised transition-[width] duration-400 ease-settle motion-reduce:transition-none"
          style={
            {
              '--bar': `calc(28px + ${largest > 0 ? (share / largest).toFixed(4) : 0} * (100% - 80px))`,
            } as CSSProperties
          }
        >
          <PairAvatar base={holding.currency} size="sm" />
        </span>
        {holding.usd !== null && `${(share * 100).toFixed(1)}%`}
      </span>
      {/* Without a price there is still an amount, so the amount leads. */}
      <span className="grid text-right font-mono leading-tight">
        <span className="text-[13px] font-medium">
          {holding.usd === null
            ? amount
            : money(view.symbol, holding.usd * view.rate)}
        </span>
        {holding.usd !== null && (
          <span className="text-[11px] text-muted-foreground">{amount}</span>
        )}
      </span>
    </li>
  )
}
