// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What you hold, in every account or in the one that is picked. */
import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { CSSProperties } from 'react'
import type { Account, AccountHolding } from '@/lib/accounts/account-values'
import type { AccountsView } from '@/hooks/use-accounts'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { mergeHoldings } from '@/lib/accounts/account-values'
import { holdingAmount, money } from '@/lib/accounts/account-money'
import { USD_PEGGED } from '@/lib/risk/position-size'

/** Rows shown before the small change is folded away. */
const ROWS = 12

const GRID =
  'grid grid-cols-[64px_minmax(0,1fr)_110px_110px] items-center gap-x-3'

export function AccountsHoldings({
  accounts,
  selected,
  scope,
  onScope,
  view,
  className,
}: {
  accounts: Array<Account>
  selected: Account | undefined
  scope: 'all' | 'one'
  onScope: (scope: 'all' | 'one') => void
  view: AccountsView
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // Paper is only ever shown alone: it is not part of what you have.
  const one = scope === 'one' || !accounts.some((a) => a.id === selected?.id)
  const holdings = useMemo(
    () =>
      one
        ? (selected?.holdings ?? [])
        : mergeHoldings(accounts.map((a) => a.holdings)),
    [accounts, one, selected],
  )
  const total = holdings.reduce((sum, h) => sum + (h.usd ?? 0), 0)
  const shown = open ? holdings : holdings.slice(0, ROWS)
  const more = holdings.length - ROWS

  return (
    <section
      className={cn(
        'flex min-w-0 flex-col rounded-board bg-card px-4 pt-3 pb-2',
        className,
      )}
    >
      <div className="flex h-[30px] items-center gap-2">
        <h2 className="min-w-0 truncate text-[13px] font-semibold">
          {t('accounts.assetAllocationLabel')}
        </h2>
        {selected && accounts.length > 1 && (
          <div className="ml-auto flex min-w-0 gap-1">
            <button
              type="button"
              aria-pressed={!one}
              className={cn(PICK, 'shrink-0', !one && PICK_ON)}
              onClick={() => onScope('all')}
            >
              {t('accounts.allAccounts')}
            </button>
            <button
              type="button"
              aria-pressed={one}
              className={cn(PICK, 'min-w-0', one && PICK_ON)}
              onClick={() => onScope('one')}
            >
              <span className="truncate">{selected.label}</span>
            </button>
          </div>
        )}
      </div>

      {holdings.length === 0 ? (
        <p className="flex min-h-[120px] flex-1 items-center justify-center px-6 text-center text-[13px] text-quiet">
          {t('accounts.noBalances')}
        </p>
      ) : (
        <>
          <div className={cn(GRID, 'h-6 text-xs text-quiet')}>
            <span>{t('accounts.tableAsset')}</span>
            <span>{t('accounts.tableShare')}</span>
            <span className="text-right">{t('accounts.tableAmount')}</span>
            <span className="text-right">
              {t('accounts.tableValue')}, {view.currency}
            </span>
          </div>
          <ul>
            {shown.map((holding) => (
              <HoldingRow
                key={holding.currency}
                holding={holding}
                share={total > 0 ? (holding.usd ?? 0) / total : 0}
                largest={(holdings[0].usd ?? 0) / (total || 1)}
                view={view}
              />
            ))}
          </ul>
          {more > 0 && (
            <button
              type="button"
              onClick={() => setOpen(!open)}
              className={cn(PICK, 'mt-1 self-start')}
            >
              <ChevronDown
                className={cn('transition-transform', open && 'rotate-180')}
                aria-hidden
              />
              {open
                ? t('accounts.fewerAssets')
                : t('accounts.moreAssets', { count: more })}
            </button>
          )}
        </>
      )}
    </section>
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
  const priced = holding.usd !== null
  return (
    <li className={cn(GRID, 'h-[37px] min-[2200px]:h-[52px]')}>
      <b className="truncate font-display text-[15px] font-semibold tracking-[-0.02em]">
        {holding.currency}
      </b>
      <span className="flex min-w-0 items-center gap-[9px] font-mono text-[13px] text-quiet">
        {/* The coin sits at the end of its bar, so the bar starts one coin wide. */}
        <span
          className="flex h-7 w-(--bar) shrink-0 justify-end rounded-full bg-raised transition-[width] duration-400 ease-settle motion-reduce:transition-none min-[2200px]:h-9 starting:w-7"
          style={
            {
              '--bar': `calc(28px + ${largest > 0 ? (share / largest).toFixed(4) : 0} * (100% - 92px))`,
            } as CSSProperties
          }
        >
          <PairAvatar
            base={holding.currency}
            size="sm"
            className="min-[2200px]:size-9"
          />
        </span>
        {priced && `${(share * 100).toFixed(1)}%`}
      </span>
      <span className="truncate text-right font-mono text-[13px] text-quiet">
        {holdingAmount(
          holding.amount,
          USD_PEGGED.has(holding.currency.toUpperCase()),
        )}
      </span>
      <span className="truncate text-right font-mono text-[13px] font-medium">
        {priced ? money(view.symbol, holding.usd! * view.rate) : '--'}
      </span>
    </li>
  )
}
