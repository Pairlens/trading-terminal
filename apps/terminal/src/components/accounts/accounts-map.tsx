// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every account as large as what it holds.
 *
 * The one you are looking at is painted in the colour of its kind; the others
 * stay quiet. A tile says less the smaller it is, and none gets too small to
 * press: an account with next to nothing in it is still an account.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { AccountLogo, accountFill, venueName } from './account-look'
import type { CSSProperties } from 'react'
import type { Account } from '@/lib/accounts/account-values'
import type { AccountsView } from '@/hooks/use-accounts'
import type { TreemapRect } from '@/lib/treemap'
import { money } from '@/lib/accounts/account-money'
import { treemap } from '@/lib/treemap'

const GAP = 10
/** The least a tile takes, as a part of the whole. */
const LEAST = 0.075

function useSize(): [
  ref: (el: HTMLElement | null) => void,
  size: { width: number; height: number },
] {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const measure = () =>
      setSize((was) =>
        was.width === el.clientWidth && was.height === el.clientHeight
          ? was
          : { width: el.clientWidth, height: el.clientHeight },
      )
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(el)
  }, [])
  return [ref, size]
}

/** What each tile weighs: its share, in steps, so a tick does not move it. */
export function tileWeights(accounts: ReadonlyArray<{ usd: number }>) {
  const total = accounts.reduce((sum, account) => sum + account.usd, 0)
  const least = Math.min(LEAST, 0.5 / Math.max(1, accounts.length))
  return accounts.map(({ usd }) =>
    Math.max(least, total > 0 ? Math.round((usd / total) * 200) / 200 : least),
  )
}

export function AccountsMap({
  accounts,
  selected,
  onSelect,
  view,
  className,
}: {
  accounts: Array<Account>
  selected: string | undefined
  onSelect: (id: string) => void
  view: AccountsView
  className?: string
}) {
  const { t } = useTranslation()
  const [ref, { width, height }] = useSize()
  const weights = tileWeights(accounts)
  const key = weights.join()
  const rects = useMemo(
    // The gap is part of each tile's cell, and the last ones hang over.
    () => treemap(key.split(',').map(Number), width + GAP, height + GAP),
    [key, width, height],
  )
  const total = accounts.reduce((sum, account) => sum + account.usd, 0)

  return (
    <ul
      ref={ref}
      aria-label={t('accounts.pageTitle')}
      className={cn(
        'relative h-(--map) shrink-0 min-[2200px]:h-auto min-[2200px]:min-h-(--map)',
        className,
      )}
      style={
        {
          '--map': `${296 + Math.max(0, accounts.length - 6) * 40}px`,
        } as CSSProperties
      }
    >
      {width > 0 &&
        accounts.map((account, i) => (
          <li key={account.id} className="contents">
            <AccountTile
              account={account}
              rect={rects[i]}
              share={total > 0 ? account.usd / total : null}
              on={account.id === selected}
              onSelect={() => onSelect(account.id)}
              view={view}
            />
          </li>
        ))}
    </ul>
  )
}

function AccountTile({
  account,
  rect,
  share,
  on,
  onSelect,
  view,
}: {
  account: Account
  rect: TreemapRect
  share: number | null
  on: boolean
  onSelect: () => void
  view: AccountsView
}) {
  const width = rect.width - GAP
  const height = rect.height - GAP
  const value = account.heard
    ? money(view.symbol, account.usd * view.rate, 0)
    : '--'
  const percent =
    share === null
      ? null
      : share > 0 && share < 0.01
        ? '<1%'
        : `${Math.round(share * 100)}%`
  const venue = venueName(account.kind, account.venue)
  const size =
    width >= 340 && height >= 180
      ? 'big'
      : height < 100
        ? 'row'
        : width >= 180 && height >= 120
          ? 'mid'
          : 'small'
  const logo = size === 'big' ? 60 : size === 'mid' ? 40 : 30

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={on}
      aria-label={`${account.label}, ${venue}, ${value}`}
      title={`${account.label}, ${venue}`}
      className={cn(
        'absolute flex cursor-pointer overflow-hidden rounded-board text-left outline-hidden transition-[background-color,color,translate,left,top,width,height] duration-250 ease-settle hover:-translate-y-[3px] focus-visible:ring-3 focus-visible:ring-ring active:translate-y-px motion-reduce:transition-none',
        on ? accountFill(account) : 'bg-card',
        size === 'row'
          ? 'items-center gap-[9px] px-[13px]'
          : 'flex-col items-start justify-between',
        size === 'big' ? 'p-5' : size !== 'row' && 'p-3.5',
      )}
      style={{ left: rect.x, top: rect.y, width, height }}
    >
      {size === 'row' ? (
        <>
          <AccountLogo kind={account.kind} venue={account.venue} size={logo} />
          <b className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold tracking-[-0.04em]">
            {account.label}
          </b>
          <span className="font-display text-[15px] font-semibold tracking-[-0.03em] tabular-nums">
            {value}
          </span>
        </>
      ) : size === 'small' ? (
        <>
          <AccountLogo kind={account.kind} venue={account.venue} size={logo} />
          <span className="w-full min-w-0">
            <b
              className={cn(
                'block truncate font-display leading-[1.05] font-semibold tracking-[-0.04em]',
                width < 130 ? 'text-base' : 'text-[19px]',
              )}
            >
              {account.label}
            </b>
            <span
              className={cn(
                'mt-[3px] block truncate text-[13px] font-medium tabular-nums',
                !on && 'text-quiet',
              )}
            >
              {value}
            </span>
          </span>
        </>
      ) : (
        <>
          <span
            className={cn(
              'flex w-full min-w-0 items-center',
              size === 'big' ? 'gap-3' : 'gap-2.5',
            )}
          >
            <AccountLogo
              kind={account.kind}
              venue={account.venue}
              size={logo}
            />
            <span className="min-w-0">
              <b
                className={cn(
                  'block truncate pb-px font-display leading-[1.05] font-semibold',
                  size === 'big'
                    ? 'text-[34px] tracking-[-0.055em] min-[2200px]:text-[52px]'
                    : 'text-[19px] tracking-[-0.04em]',
                )}
              >
                {account.label}
              </b>
              {venue !== account.label && (
                <span
                  className={cn(
                    'block truncate font-medium',
                    size === 'big'
                      ? 'mt-[5px] text-[15px]'
                      : 'mt-[3px] text-[13px]',
                    !on && 'text-quiet',
                  )}
                >
                  {venue}
                </span>
              )}
            </span>
          </span>
          <span className="flex w-full items-end justify-between gap-3 font-display leading-none font-semibold tabular-nums">
            <span
              className={
                size === 'big'
                  ? 'text-[50px] font-bold tracking-[-0.06em] min-[2200px]:text-[96px]'
                  : 'text-[15px] tracking-[-0.03em]'
              }
            >
              {value}
            </span>
            {percent && (
              <span
                className={cn(
                  'text-[19px] tracking-[-0.04em]',
                  size === 'big' && 'min-[2200px]:text-[34px]',
                )}
              >
                {percent}
              </span>
            )}
          </span>
        </>
      )}
    </button>
  )
}
