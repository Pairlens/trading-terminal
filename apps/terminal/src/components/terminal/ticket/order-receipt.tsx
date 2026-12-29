// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The receipt an order prints.
 *
 * It says what was sent the moment the venue takes the order, and what was
 * actually filled as soon as the venue reports it: the title goes from
 * "Buying" to "Bought", and the estimate gives way to the average price, the
 * total and the fee on the venue's own order event. A venue that never reports
 * back leaves it at what we know, which is that the order was sent.
 */
import { useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import { SlipButton } from './ticket-parts'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Tear } from '@/lib/motion/tear-receipt'
import type { TicketExits } from '@/lib/orders/ticket-exits'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { createTear } from '@/lib/motion/tear-receipt'
import { fitTitle } from '@/lib/fit-title'
import {
  formatAmount,
  formatOrderAmount,
  formatOrderTotal,
  formatPrice,
} from '@/lib/format-price'
import { revealFill, useCanRevealFill } from '@/lib/trading/reveal-fill'
import {
  getOrderEvents,
  subscribeOrderEvents,
} from '@/stores/order-events-store'

export type OrderReceiptData = {
  orderId?: string
  side: 'buy' | 'sell'
  kind: 'market' | 'limit'
  /** Units of the thing traded, as far as the ticket could tell. */
  amount: number | null
  /** What those units are called: "BTC", "contracts". */
  unit: string
  /** Units of the base asset per unit above; 1 outside perps. */
  contractSize?: number
  price: number | null
  /** What the price and the total are in. */
  quote: string
  venue: string
  /** How this instrument writes a price, where it is not a plain number. */
  formatPrice?: (price: number) => string
  /** The stop loss and the take profit that went along with it. */
  exits?: TicketExits
}

function useFill(orderId: string | undefined) {
  const events = useSyncExternalStore(
    subscribeOrderEvents,
    getOrderEvents,
    getOrderEvents,
  )
  const event = orderId
    ? events.find((candidate) => candidate.orderId === orderId)
    : undefined
  const size = Number(event?.fillSize)
  const price = Number(event?.avgPrice)
  if (!event || !(size > 0) || !(price > 0)) return null
  const fee = Math.abs(Number(event.fee))
  return {
    size,
    price,
    whole: event.status === 'filled',
    fee: fee > 0 ? fee : null,
    feeCurrency: event.feeCcy,
  }
}

export function OrderReceipt({
  receipt,
  onNew,
  phone = false,
  className,
}: {
  receipt: OrderReceiptData
  /** The paper is off: show the ticket again. */
  onNew: (from: 'pointer' | 'keyboard') => void
  /** The whole sheet is the receipt, and the way back stands under it. */
  phone?: boolean
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const paper = useRef<HTMLDivElement>(null)
  const tearing = useRef(false)
  const canReveal = useCanRevealFill()
  const fill = useFill(receipt.orderId)

  const amount = fill?.size ?? receipt.amount
  const price = fill?.price ?? receipt.price
  const total =
    amount !== null && price !== null
      ? amount * price * (receipt.contractSize ?? 1)
      : null
  const totalText =
    total !== null ? formatOrderTotal(total, receipt.quote, i18n.language) : ''
  const what =
    amount === null
      ? receipt.unit
      : `${formatOrderAmount(amount, i18n.language)} ${receipt.unit}`
  const done = fill !== null && fill.whole
  const buying = receipt.side === 'buy'
  const title = done
    ? t(buying ? 'terminal.receipt.bought' : 'terminal.receipt.sold', {
        amount: what,
      })
    : receipt.kind === 'limit'
      ? t(
          buying
            ? 'terminal.receipt.orderToBuy'
            : 'terminal.receipt.orderToSell',
          { amount: what },
        )
      : t(buying ? 'terminal.receipt.buying' : 'terminal.receipt.selling', {
          amount: what,
        })

  const begin = (clientX: number | null, next: () => void): Tear | null => {
    const node = paper.current
    if (!node || tearing.current || prefersReducedMotion()) return null
    tearing.current = true
    const box = node.getBoundingClientRect()
    // It tears towards the side you press, the way a till receipt does.
    const fromRight = clientX === null || (clientX - box.left) / box.width > 0.5
    return createTear(node, fromRight, next)
  }

  /** From the keyboard there is no x. */
  const tearOff = (clientX: number | null) => {
    const next = () => onNew(clientX === null ? 'keyboard' : 'pointer')
    const tear = begin(clientX, next)
    if (tear) tear.go()
    else if (!tearing.current) next()
  }

  /**
   * A button on paper that is still being printed answers the press itself. It
   * moves on with the paper, so by the time you let go you may be next to it,
   * and the browser makes no click of a press that ends somewhere else.
   */
  const answered = useRef(false)
  const onPaper = (act: (clientX: number | null) => void) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      const printing = (paper.current?.getAnimations().length ?? 0) > 0
      answered.current = printing && event.button === 0
      if (answered.current) act(event.clientX)
    },
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      const keyboard = event.detail === 0
      if (answered.current && !keyboard) return
      act(keyboard ? null : event.clientX)
    },
  })

  // The paper also comes off by hand: pull it down and it tears as far as you
  // pull. Let go early and it swings back.
  const pullOff = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || prefersReducedMotion() || tearing.current) return
    if ((event.target as HTMLElement).closest('button')) return
    const startX = event.clientX
    const startY = event.clientY
    let tear: Tear | null = null
    let lastX = startX
    let lastY = startY
    let lastAt = event.timeStamp
    let vx = 0
    let vy = 0
    let grabbed: [number, number] | null = null

    const move = (e: PointerEvent) => {
      const dt = Math.max(1, e.timeStamp - lastAt) / 1000
      vx += ((e.clientX - lastX) / dt - vx) * 0.4
      vy += ((e.clientY - lastY) / dt - vy) * 0.4
      lastX = e.clientX
      lastY = e.clientY
      lastAt = e.timeStamp
      const pulled = e.clientY - startY
      if (!tear) {
        if (pulled < 5) return
        tear = begin(startX, () => onNew('pointer'))
        if (!tear) return
      }
      if (!tear.off) tear.pull(pulled)
      if (tear.off) {
        grabbed ??= [e.clientX, e.clientY]
        tear.follow(e.clientX - grabbed[0], e.clientY - grabbed[1] + 16)
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!tear) return
      if (tear.off) {
        tear.drop(
          Math.max(-900, Math.min(900, vx)),
          Math.max(-1100, Math.min(1400, vy)),
        )
      } else if (tear.progress > 0.35 || (tear.progress > 0.06 && vy > 500)) {
        tear.go()
      } else {
        tear.back()
        tearing.current = false
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  return (
    <div className={className}>
      <div className="order-receipt-slot" />
      <div className="order-receipt-tray">
        <div
          ref={paper}
          role="status"
          className="order-receipt cursor-grab active:cursor-grabbing"
          data-phone={phone ? '' : undefined}
          onPointerDown={pullOff}
        >
          <h3
            className="font-display text-[21px] leading-[1.08] font-semibold tracking-[-0.035em] text-balance"
            style={
              phone
                ? {
                    fontSize: fitTitle(title, {
                      size: 46,
                      width: 290,
                      height: 140,
                    }),
                  }
                : undefined
            }
          >
            {title}
          </h3>
          <dl className="mt-3 mb-3.5 grid grid-cols-[1fr_auto] gap-x-3 gap-y-[5px] font-mono text-xs leading-[1.3] font-medium tabular-nums">
            {price !== null && (
              <Line label={t('terminal.trade.price')}>
                {(receipt.formatPrice ?? formatPrice)(price)}
              </Line>
            )}
            {total !== null && !phone && (
              <Line label={t('positions.total')}>
                {totalText} {receipt.quote}
              </Line>
            )}
            {receipt.exits?.target && (
              <Line label={t('terminal.trade.takeProfit')}>
                {formatPrice(Number(receipt.exits.target))}
              </Line>
            )}
            {receipt.exits?.stop && (
              <Line label={t('terminal.trade.stopLoss')}>
                {formatPrice(Number(receipt.exits.stop))}
              </Line>
            )}
            {fill?.fee != null && (
              <Line
                label={t('terminal.receipt.venueFee', { venue: receipt.venue })}
              >
                {formatAmount(fill.fee)} {fill.feeCurrency}
              </Line>
            )}
          </dl>
          {phone ? (
            total !== null && (
              <div className="order-receipt-total">
                <span className="sr-only">{t('positions.total')}</span>
                {totalText}
                <small>{receipt.quote}</small>
              </div>
            )
          ) : (
            <div className="flex flex-wrap gap-1.5">
              <SlipButton {...onPaper(tearOff)}>
                {t('terminal.receipt.newOrder')}
              </SlipButton>
              {canReveal && done && (
                <SlipButton
                  quiet
                  {...onPaper(() => revealFill(receipt.orderId))}
                >
                  {t('terminal.receipt.seeFill')}
                </SlipButton>
              )}
            </div>
          )}
        </div>
      </div>
      {phone ? (
        <button
          type="button"
          className="mt-auto flex h-14 w-full shrink-0 items-center justify-center rounded-2xl bg-well font-display text-lg leading-none font-semibold tracking-[-0.02em] transition-transform active:scale-[0.98]"
          onClick={(event) =>
            tearOff(event.detail === 0 ? null : event.clientX)
          }
        >
          {t('terminal.receipt.newOrder')}
        </button>
      ) : null}
    </div>
  )
}

function Line({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <>
      <dt className="min-w-0 truncate">{label}</dt>
      <dd className="text-right">{children}</dd>
    </>
  )
}
