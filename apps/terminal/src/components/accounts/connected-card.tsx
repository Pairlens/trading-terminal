// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The account is in: its colour spreads over the window from the lock the key
 * went into, and what the account holds drops in as coins.
 *
 * The coins wait for the venue's own answer. A venue that says nothing, or an
 * empty account, gets the card without them.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Plus } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { AccountLogo, accountFill, venueName } from './account-look'
import type { RefObject } from 'react'
import type { Account } from '@/lib/accounts/account-values'
import type { ConnectedAccount } from '@/hooks/use-connect-wizard-state'
import { Letters } from '@/components/chrome/letters'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useAccounts } from '@/hooks/use-accounts'
import { money } from '@/lib/accounts/account-money'
import { coinWorth, dropCoins } from '@/lib/motion/coin-drop'
import {
  closeAround,
  dropIn,
  jumpLetters,
  middleWithin,
  spreadFrom,
} from '@/lib/motion/spread'
import { jumpTo, kick } from '@/lib/motion/travel'

/** Long enough for the slower balances of the same account to arrive too. */
const SETTLE_MS = 600
/** The most that a coin without a price holds up the others. */
const PRICES_MS = 2500
const COIN_RADIUS = 29
const COINS_AT_MOST = 24

type Purse = {
  total: number
  each: number
  coins: Array<{ currency: string; value: number; radius: number }>
}

function purseOf(account: Account): Purse | null {
  const total = account.usd
  if (total <= 0) return null
  const each = coinWorth(total)
  const coins = account.holdings.flatMap(({ currency, usd }) => {
    // Less than half a coin is in the total, and in the last coin.
    const count = Math.round((usd ?? 0) / each)
    return Array.from({ length: count }, () => ({
      currency,
      value: (usd ?? 0) / count,
      radius: COIN_RADIUS * (0.94 + 0.12 * Math.random()),
    }))
  })
  const most = account.holdings.at(0)
  if (coins.length === 0 && most) {
    coins.push({ currency: most.currency, value: total, radius: COIN_RADIUS })
  }
  // Mixed, so what comes down is not one coin after the other.
  coins.sort(() => Math.random() - 0.5)
  return { total, each, coins: coins.slice(0, COINS_AT_MOST) }
}

export function ConnectedCard({
  connected,
  paper,
  from,
  onStart,
  onSee,
  onAnother,
}: {
  connected: ConnectedAccount
  paper: boolean
  /** The lock the key went into. */
  from: RefObject<Element | null>
  onStart: () => void
  /** Absent where there is no page of accounts to go to. */
  onSee?: () => void
  onAnother: () => void
}) {
  const { t } = useTranslation()
  const view = useAccounts()
  const account = view.accounts.find((a) => a.id === connected.id)
  const venue = venueName(connected.kind, connected.venue)

  const card = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const logo = useRef<HTMLSpanElement>(null)
  const amount = useRef<HTMLSpanElement>(null)
  const leaving = useRef(false)

  useLayoutEffect(() => {
    const box = card.current
    const words = title.current
    if (!box || !words) return
    const point = from.current
      ? middleWithin(from.current, box)
      : { x: box.offsetWidth / 2, y: box.offsetHeight / 2 }
    spreadFrom(box, point)
    jumpLetters(words, box, point)
    dropIn(logo.current, 160)
    // Read out, and past any button a second Enter would press.
    words.focus({ preventScroll: true })
  }, [from])

  // What it holds is taken once: prices move on, a pile of coins does not.
  const held = Boolean(account && account.holdings.length > 0)
  const priced = held && account?.holdings.every((h) => h.usd !== null)
  const latest = useRef(account)
  latest.current = account
  const [purse, setPurse] = useState<Purse | null>(null)
  useEffect(() => {
    if (!held || purse) return
    const timer = setTimeout(
      () => setPurse(latest.current ? purseOf(latest.current) : null),
      priced ? SETTLE_MS : PRICES_MS,
    )
    return () => clearTimeout(timer)
  }, [held, priced, purse])

  const format = useRef<(value: number) => string>(() => '')
  format.current = (value) => money(view.symbol, value * view.rate)

  const coinRefs = useRef<Array<HTMLSpanElement | null>>([])
  useLayoutEffect(() => {
    const box = card.current
    if (!box || !purse) return
    const right = box.offsetWidth
    return dropCoins(box, {
      coins: purse.coins.flatMap(({ radius, value }, i) => {
        const element = coinRefs.current[i]
        return element ? [{ element, radius, value }] : []
      }),
      walls: [...box.querySelectorAll('[data-word], button')],
      from: [right * 0.7, right - COIN_RADIUS * 2],
      total: purse.total,
      onTotal: (value) => {
        if (amount.current) amount.current.textContent = format.current(value)
      },
    })
  }, [purse])

  /** The window closes around the logo, which goes where accounts live. */
  const leave = async (then: () => void) => {
    if (leaving.current) return
    leaving.current = true
    const box = card.current?.closest<HTMLElement>('[role="dialog"]')
    const home = document.querySelector('[data-message-home="accounts"]')
    if (box && logo.current && home) {
      await closeAround(box, logo.current)
      void jumpTo(logo.current, home, { ms: 430, spin: -200 }).then(() =>
        kick(home, 4),
      )
      box.style.visibility = 'hidden'
    }
    then()
  }

  const quietButton =
    'h-11 px-5 text-[15px] text-current max-md:h-[52px] max-md:text-base'

  return (
    <div
      ref={card}
      className={cn(
        'absolute inset-0 z-10 flex animate-in flex-col justify-between gap-8 overflow-hidden p-6 fade-in-0 duration-100 md:px-[34px] md:py-8',
        accountFill({ kind: connected.kind, paper }),
      )}
    >
      {purse?.coins.map(({ currency, radius }, i) => (
        <span
          key={i}
          ref={(element) => {
            coinRefs.current[i] = element
          }}
          aria-hidden
          className="invisible absolute top-0 left-0 z-20 cursor-grab touch-none rounded-full select-none active:cursor-grabbing"
          style={{ width: radius * 2, height: radius * 2 }}
        >
          <PairAvatar
            base={currency}
            className="pointer-events-none size-full text-sm"
          />
        </span>
      ))}

      <div className="flex min-h-[92px] items-center gap-5">
        <span ref={logo} className="shrink-0">
          <AccountLogo
            kind={connected.kind}
            venue={connected.venue}
            className="size-[76px] rounded-[20px] md:size-[92px] md:rounded-3xl"
          />
        </span>
        {purse && (
          <p className="min-w-0 animate-in fade-in-0 duration-300">
            <span
              ref={amount}
              className="block truncate font-display text-[clamp(30px,5vw,40px)] leading-none font-bold tracking-[-0.055em] tabular-nums"
            >
              {format.current(0)}
            </span>
            <span className="mt-1.5 block text-[13.5px] font-medium">
              {t('accounts.coinWorth', {
                amount: money(
                  view.symbol,
                  purse.each * view.rate,
                  purse.each * view.rate < 1 ? 2 : 0,
                ),
              })}
            </span>
          </p>
        )}
      </div>

      <div>
        <h2
          ref={title}
          tabIndex={-1}
          className="max-w-[720px] font-display text-[clamp(52px,11.4vw,97px)] leading-[0.88] font-bold tracking-[-0.07em] text-balance outline-hidden"
        >
          <Letters>
            {connected.kind === 'wallet'
              ? t('accounts.walletConnected', { chain: venue })
              : paper
                ? t('accounts.venueConnectedPaper', { venue })
                : t('accounts.venueConnected', { venue })}
          </Letters>
        </h2>
        <p className="mt-[18px] max-w-[440px] text-[17px] leading-[1.4] font-medium">
          {held ? t('accounts.connectedHeard') : t('accounts.connectedWaiting')}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 max-md:flex-col">
        <Button
          size="lg"
          className={cn(
            quietButton,
            paper
              ? 'bg-solid-foreground text-solid hover:bg-solid-foreground'
              : 'bg-ink text-cream hover:bg-ink',
          )}
          onClick={() => void leave(onStart)}
        >
          {t('accounts.startTrading')}
          <ArrowRight className="size-[17px]" strokeWidth={2.25} aria-hidden />
        </Button>
        {onSee && (
          <Button
            size="lg"
            className={cn(
              quietButton,
              'bg-[color-mix(in_oklab,currentColor_13%,transparent)] hover:bg-[color-mix(in_oklab,currentColor_19%,transparent)]',
            )}
            onClick={() => void leave(onSee)}
          >
            {t('accounts.seeAccounts')}
          </Button>
        )}
        <Button
          size="lg"
          className={cn(
            quietButton,
            'bg-transparent hover:bg-[color-mix(in_oklab,currentColor_9%,transparent)]',
          )}
          onClick={onAnother}
        >
          <Plus className="size-[17px]" strokeWidth={2.25} aria-hidden />
          {t('accounts.connectAnother')}
        </Button>
      </div>
    </div>
  )
}
