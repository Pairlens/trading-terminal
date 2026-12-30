// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the terminal says about orders.
 *
 * An order that was placed says so on its own button and leaves a receipt. The
 * messages are for the two things a button cannot say: an order that did not
 * go through and waits for your next move, and one that filled later, while
 * you were looking at something else.
 */
import { OctagonX, SearchCheck, ShieldAlert } from 'lucide-react'

import { isTokenAddress } from '@pairlens/shared/market-ref'

import { hush, say } from './messages-store'
import { refusalReason } from './refusal-reason'
import type { MessageAction } from './messages-store'
import type { ReactNode } from 'react'
import type { OrderEvent } from '@/stores/order-events-store'

import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { tokenTicker } from '@/lib/dex/token-label'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'
import i18n from '@/lib/i18n'
import { isPerpPairKey, splitPairAssets } from '@/lib/pairs'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'
import {
  getOrderEvents,
  subscribeOrderEvents,
} from '@/stores/order-events-store'
import { lookupPredictionOutcome } from '@/stores/prediction-directory-store'
import { lookupDisplayToken } from '@/stores/token-directory-store'

/** One at a time: the next failure replaces the last, a new try clears it. */
const TROUBLE = 'order-trouble'

/** An order did not go through. Stays in front until somebody answers it. */
export function orderTrouble(
  title: ReactNode,
  reason?: ReactNode,
  actions?: Array<MessageAction>,
): void {
  say(
    {
      look: 'need',
      icon: OctagonX,
      title,
      detail:
        (typeof reason === 'string' ? refusalReason(reason) : reason) ||
        undefined,
      needsYou: true,
      stays: true,
      actions,
    },
    TROUBLE,
  )
}

/**
 * The order is in, and the stop loss or take profit that was to go along with
 * it is not. Whoever sent it may believe that they are protected, so this waits
 * for an answer, in the place where the next order would clear it: not there.
 */
export function sayExitsMissing(
  { market, pair }: { market: string; pair: string },
  reason: string,
): void {
  say(
    {
      look: 'need',
      icon: ShieldAlert,
      title: i18n.t('messages.exitsMissing.title'),
      detail: i18n.t('messages.exitsMissing.detail', {
        pair: splitPairAssets(pair).base,
        venue: CREDENTIAL_SCHEMAS[market]?.label ?? market.toUpperCase(),
        reason: refusalReason(reason).replace(/\.$/, ''),
      }),
      needsYou: true,
      stays: true,
    },
    `exits-missing:${market}:${pair}`,
  )
}

/**
 * On paper, at an exchange that only looks an order over. The button says that
 * it went well, and then no order shows up anywhere, which this explains.
 */
export function sayOnlyLookedAt(market: string): void {
  const venue = CREDENTIAL_SCHEMAS[market]?.label ?? market.toUpperCase()
  say(
    {
      look: 'note',
      icon: SearchCheck,
      title: i18n.t('messages.onlyLookedAt.title', { venue }),
      detail: i18n.t('messages.onlyLookedAt.detail', { venue }),
    },
    `only-looked-at:${market}`,
  )
}

/** The person is trying again, so the last refusal has been answered. */
export function clearOrderTrouble(): void {
  hush(TROUBLE, 'answered')
}

/**
 * An order that was waiting at the venue has filled.
 *
 * Green or red because money moved. A paper order says it was paper and keeps
 * the plain block: those two colours are for money, and none did.
 */
export function sayFill(order: OrderEvent): void {
  const size = Number(order.fillSize) || Number(order.size)
  const price = Number(order.avgPrice) || Number(order.price)
  if (!(size > 0)) return

  const bought = order.side === 'buy'
  const paper = order.mode === 'paper'
  const venue =
    CREDENTIAL_SCHEMAS[order.market]?.label ?? order.market.toUpperCase()
  const outcome = lookupPredictionOutcome(order.pair)
  const { base, quote } = splitPairAssets(order.pair)
  const perp = !outcome && isPerpPairKey(order.pair)
  const counted = outcome !== null || perp

  const unit = counted
    ? i18n.t('terminal.trade.contracts').toLowerCase()
    : tokenTicker(
        base,
        isTokenAddress(base) ? lookupDisplayToken(order.market, base) : null,
      ).label
  const at = outcome ? formatPredictionPrice(price) : formatBookPrice(price)
  const place =
    price > 0
      ? i18n.t(paper ? 'messages.fill.paperAt' : 'messages.fill.at', {
          price: at,
          venue,
        })
      : venue
  // A contract count says how many, not of what.
  const what = outcome ? outcome.outcome : perp ? `${base}-${quote}` : null
  const total = !counted && price > 0 ? size * price : null

  say(
    {
      look: paper ? 'note' : bought ? 'buy' : 'sell',
      picture: (
        <PairAvatar
          base={base}
          market={order.market}
          size="lg"
          // Without a logo, the letters in the message's own two colours.
          className="bg-(--msg-ink) text-(--msg)"
        />
      ),
      pictureShape: 'coin',
      title: i18n.t(bought ? 'messages.fill.bought' : 'messages.fill.sold', {
        amount: `${size.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${unit}`,
      }),
      detail: what ? `${what} · ${place}` : place,
      value:
        total !== null
          ? `${total.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} ${quote}`
          : undefined,
      home: perp ? 'pane:futures-positions' : 'pane:positions',
    },
    `fill-${order.orderId}`,
  )
}

/**
 * Watch for orders that fill while they wait. A market order never waits, and
 * the ticket has already said what became of it.
 */
export function startFillMessages(): () => void {
  const waiting = new Set<string>()
  const waits = (order: OrderEvent) =>
    order.triggerOrder === true || order.type !== 'market'

  const read = () => {
    for (const order of getOrderEvents()) {
      if (order.status === 'live' || order.status === 'partially_filled') {
        if (waits(order)) waiting.add(order.orderId)
      } else if (waiting.delete(order.orderId) && order.status === 'filled') {
        sayFill(order)
      }
    }
  }
  read()
  return subscribeOrderEvents(read)
}
