// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every account as large as what it holds, the way the Accounts page draws
 * them, in the width of a phone.
 *
 * The largest one wears the colour of its kind and says everything; the others
 * say less the smaller they are. Practice accounts are cream and stand apart
 * from the real ones, because what is in them is not worth anything.
 */
import { memo, useMemo } from 'react'
import { Eye, Monitor } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { priceEms } from '../../lib/price-width'
import { useAccountPermission } from '../../lib/venue-permission'
import { PRESS } from '../../primitives/press'
import type { CSSProperties, MouseEvent } from 'react'
import type { ValuedAccounts } from '../../lib/use-valued-accounts'
import type { Account } from '@/lib/accounts/account-values'
import {
  AccountLogo,
  PAPER_FILL,
  accountFill,
  venueName,
} from '@/components/accounts/account-look'
import { tileWeights } from '@/components/accounts/accounts-map'
import { money } from '@/lib/accounts/account-money'
import { treemap } from '@/lib/treemap'

/** The map is laid out for this width and stretched to the phone's. */
const WIDTH = 384

/** One account does not need the room that six share. */
const heightFor = (accounts: number): number =>
  accounts === 1
    ? 190
    : accounts === 2
      ? 236
      : 344 + Math.max(0, accounts - 6) * 44

/** What it can do here, as a line of its own. */
const CAN = {
  trade: 'mobile.settings.trading',
  read: 'mobile.accounts.readOnlyTitle',
  none: 'mobile.pickers.desktopOnlyVenue',
} as const

export type OpenAccount = (
  id: string,
  event: MouseEvent<HTMLButtonElement>,
) => void

export const AccountTiles = memo(function AccountTiles({
  view,
  onOpen,
}: {
  view: ValuedAccounts
  onOpen: OpenAccount
}) {
  const { real, paper } = view
  const key = tileWeights(real).join()
  const height = heightFor(real.length)
  const rects = useMemo(
    () => (key ? treemap(key.split(',').map(Number), WIDTH, height) : []),
    [key, height],
  )

  return (
    <div className="grid gap-1.5">
      {real.length > 0 ? (
        // Half a gap over on every side, so the outer tiles end at the edge.
        <ul className="relative -m-[3px]" style={{ height }}>
          {real.map((account, i) => (
            <li
              className="absolute p-[3px]"
              key={account.id}
              style={{
                left: `${(rects[i].x / WIDTH) * 100}%`,
                top: rects[i].y,
                width: `${(rects[i].width / WIDTH) * 100}%`,
                height: rects[i].height,
              }}
            >
              <Tile
                account={account}
                big={rects[i].width >= 220 && rects[i].height >= 150}
                className={i === 0 ? accountFill(account) : 'bg-card'}
                onOpen={onOpen}
                view={view}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {paper.length > 0 ? (
        <ul className="grid grid-cols-2 gap-1.5 *:h-[92px] [&>:last-child:nth-child(odd)]:col-span-2">
          {paper.map((account) => (
            <li key={account.id}>
              <Tile
                account={account}
                className={PAPER_FILL}
                onOpen={onOpen}
                view={view}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
})

function Tile({
  account,
  big = false,
  view,
  onOpen,
  className,
}: {
  account: Account
  big?: boolean
  view: ValuedAccounts
  onOpen: OpenAccount
  className?: string
}) {
  const { t } = useTranslation()
  const permission = useAccountPermission(account)
  const venue = venueName(account.kind, account.venue)
  const value =
    account.heard && view.rate !== null
      ? money(view.symbol, account.usd * view.rate, 0)
      : null
  const can =
    permission === 'trade'
      ? t('mobile.panels.trading')
      : permission === 'read'
        ? t('mobile.shell.readOnly')
        : t('mobile.pickers.desktopOnlyVenue')
  // Trading is what an account is for. Only the ones that can't say so.
  const Mark =
    permission === 'trade' ? null : permission === 'read' ? Eye : Monitor
  const quiet = className === 'bg-card' && 'text-quiet'

  return (
    <button
      aria-label={[
        account.label,
        venue,
        account.paper ? t('accounts.paper') : can,
        value,
      ]
        .filter(Boolean)
        .join(', ')}
      className={cn(
        'pl-press @container flex size-full flex-col justify-between text-left',
        big ? 'rounded-[20px] p-4' : 'rounded-2xl px-[11px] pt-[11px] pb-2.5',
        className,
      )}
      onClick={(event) => onOpen(account.id, event)}
      type="button"
      {...PRESS}
    >
      <span className="flex w-full items-start justify-between">
        <AccountLogo
          kind={account.kind}
          size={big ? 40 : 24}
          venue={account.venue}
        />
        {Mark ? <Mark aria-hidden className={cn('size-4', quiet)} /> : null}
      </span>
      {big ? (
        <span className="w-full min-w-0">
          <b className="block truncate pb-px font-display text-2xl leading-[1.05] font-semibold tracking-[-0.05em]">
            {account.label}
          </b>
          <span className="mt-0.5 block truncate text-[14.5px] font-medium">
            {venue === account.label
              ? t(CAN[permission])
              : t('mobile.settings.venueCan', { venue, can })}
          </span>
          <span
            className="mt-1.5 -ml-0.5 block font-display text-[min(54px,calc(100cqw/var(--ems)))] leading-[0.92] font-bold tracking-[-0.07em] tabular-nums"
            style={{ '--ems': priceEms(value ?? '--') } as CSSProperties}
          >
            {value ?? '--'}
          </span>
        </span>
      ) : (
        <span className="w-full min-w-0">
          <b className="block truncate pb-px font-display text-[14.5px] leading-[1.1] font-semibold tracking-[-0.035em]">
            {account.label}
          </b>
          <span
            className={cn('mt-0.5 flex justify-between gap-2 text-xs', quiet)}
          >
            <span className="truncate">
              {account.paper ? t('accounts.paper') : (value ?? venue)}
            </span>
            {account.paper && value ? (
              <span className="shrink-0 tabular-nums">{value}</span>
            ) : null}
          </span>
        </span>
      )}
    </button>
  )
}
