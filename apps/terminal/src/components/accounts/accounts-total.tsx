// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { KIND_FILL, PAPER_FILL } from './account-look'
import type { Account, AccountKind } from '@/lib/accounts/account-values'
import type { AccountsView } from '@/hooks/use-accounts'
import type { DisplayCurrency } from '@/lib/settings/display-currencies'
import { useDisplayCurrency } from '@/hooks/use-display-currency'
import { DISPLAY_CURRENCIES } from '@/lib/settings/display-currencies'
import { money, moneyParts } from '@/lib/accounts/account-money'

const KINDS: Array<AccountKind> = ['exchange', 'wallet', 'broker']

const sum = (accounts: Array<Account>) =>
  accounts.reduce((total, account) => total + account.usd, 0)

/** Everything you have, and how much of it is where. */
export function AccountsTotal({
  accounts,
  paper,
  view,
}: {
  accounts: Array<Account>
  /** All of it is practice money: the whole card says so. */
  paper: boolean
  view: AccountsView
}) {
  const { t, i18n } = useTranslation()
  const { currency, setCurrency } = useDisplayCurrency()
  const heard = accounts.some((account) => account.heard)
  const [whole, cents] = moneyParts(view.symbol, sum(accounts) * view.rate)
  const kindNames: Record<AccountKind, string> = {
    exchange: t('accounts.kindExchanges'),
    wallet: t('accounts.kindWallets'),
    broker: t('accounts.kindBrokers'),
  }
  const currencyNames = useMemo(
    () => new Intl.DisplayNames([i18n.language], { type: 'currency' }),
    [i18n.language],
  )
  const kinds = KINDS.filter((kind) => accounts.some((a) => a.kind === kind))

  return (
    <section
      className={cn(
        '@container shrink-0 rounded-board px-[22px] pt-[18px] pb-5',
        paper ? PAPER_FILL : 'bg-card',
      )}
    >
      <div className="flex flex-wrap items-end gap-x-[26px] gap-y-4">
        <div className="min-w-0">
          <h1 className={cn('text-sm font-medium', !paper && 'text-quiet')}>
            {paper ? t('accounts.paper') : t('accounts.portfolioTotal')}
          </h1>
          <p className="mt-0.5 -ml-[0.05em] font-display text-[clamp(48px,10.4cqi,97px)] leading-[0.92] font-bold tracking-[-0.065em] whitespace-nowrap tabular-nums @min-[1500px]:text-[120px]">
            {heard ? whole : '--'}
            {heard && (
              <small
                className={cn(
                  'text-[0.5em] tracking-[-0.05em]',
                  !paper && 'text-quiet',
                )}
              >
                {cents}
              </small>
            )}
          </p>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${t('settings.currency.title')}: ${view.currency}`}
            className={cn(
              'mb-1.5 inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-[9px] px-[11px] text-[13px] font-semibold outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-ring active:translate-y-px',
              paper
                ? 'bg-[color-mix(in_oklab,currentColor_12%,transparent)]'
                : 'bg-raised',
            )}
          >
            {view.currency}
            <ChevronDown className="size-3.5" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={currency}
              onValueChange={(next: DisplayCurrency) => setCurrency(next)}
            >
              {DISPLAY_CURRENCIES.map((option) => (
                <DropdownMenuRadioItem key={option.code} value={option.code}>
                  <span className="w-10 font-semibold">{option.code}</span>
                  {currencyNames.of(option.code)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {paper ? (
          <p className="mb-2 ml-auto text-[15px] font-medium">
            {t('accounts.paperDescription')}
          </p>
        ) : (
          kinds.length > 1 && (
            <dl className="mb-1.5 ml-auto flex gap-[30px]">
              {kinds.map((kind) => (
                <div key={kind} className="grid gap-1">
                  <dt className="flex items-center gap-[7px] text-[13px] font-medium text-quiet">
                    <i
                      className={cn(
                        'size-[9px] rounded-[3px]',
                        KIND_FILL[kind],
                      )}
                      aria-hidden
                    />
                    {kindNames[kind]}
                  </dt>
                  <dd className="font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em] tabular-nums">
                    {money(
                      view.symbol,
                      sum(accounts.filter((a) => a.kind === kind)) * view.rate,
                      0,
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )
        )}
      </div>
    </section>
  )
}
