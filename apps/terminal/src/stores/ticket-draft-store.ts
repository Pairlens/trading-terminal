// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order somebody worked out in another panel or drew on the chart, on its
 * way to the ticket.
 *
 * It fills the fields and nothing else: whoever put it there still reads it in
 * the ticket, picks the account and presses the button, with every check on
 * the way. It lives in memory and not for long, because an amount is worked
 * out from the price of that minute.
 */
import { create } from 'zustand'

import type { TicketExits } from '@/lib/orders/ticket-exits'
import { normalizePairKey } from '@/lib/pairs'

export type DraftAmount = {
  side: 'buy' | 'sell'
  /** How much, in the quote currency. */
  amount: number
  /** The same in the coin, for a ticket that counts coins or contracts. */
  units: number
}

/** Where on the page each price of a draft was, to come from there. */
export type DraftOrigin = Record<
  'price' | 'target' | 'stop',
  { x: number; y: number } | null
>

export type TicketDraft = {
  market: string
  pairKey: string
  side: 'buy' | 'sell'
  /** Left out where only the prices are known: the ticket keeps its amount. */
  size?: Pick<DraftAmount, 'amount' | 'units'>
  /** Null for "at the market price". */
  price: number | null
  exits?: TicketExits
  from?: DraftOrigin
  at: number
}

/** How long it waits for somebody to add a ticket to the board. */
const WAITS_FOR = 2 * 60_000

/**
 * What to write in the amount field, never more than the draft says.
 *
 * Buying is written in money. Selling a coin is written in the coin, because
 * that is what leaves the account. A futures ticket counts contracts.
 */
export function ticketFields(
  { side, amount, units }: DraftAmount,
  contractSize: number | null,
): { size: string; unit?: 'base' | 'quote' } {
  if (contractSize !== null) return { size: floorTo(units / contractSize, 3) }
  if (side === 'sell') return { size: floorTo(units, 6), unit: 'base' }
  return {
    size:
      amount >= 1 ? plain(Math.floor(amount * 100) / 100) : floorTo(amount, 4),
    unit: 'quote',
  }
}

/** Down to so many digits that count: 0.012345 to 0.0123, 1234.5 to 1234. */
function floorTo(value: number, digits: number): string {
  if (!(value > 0)) return ''
  const step = 10 ** Math.max(0, digits - 1 - Math.floor(Math.log10(value)))
  return plain(Math.floor(value * step + 1e-9) / step)
}

/** Without the 1e-7 that String would write. */
const plain = (value: number): string => value.toFixed(10).replace(/\.?0+$/, '')

type TicketDraftStore = {
  draft: TicketDraft | null
  /** What each ticket on the board trades, by `ticketKey`. */
  open: Array<string>
  put: (draft: TicketDraft) => void
  /** The draft for this ticket, which is then nobody else's. */
  take: (key: string) => TicketDraft | null
  /** A ticket is on the board. Returns how to say that it is gone. */
  arrive: (key: string) => () => void
}

export const ticketKey = (market: string, pairKey: string): string =>
  `${market} ${normalizePairKey(pairKey)}`

export const useTicketDraftStore = create<TicketDraftStore>((set, get) => ({
  draft: null,
  open: [],
  put: (draft) => set({ draft }),
  take: (key) => {
    const { draft } = get()
    if (!draft || ticketKey(draft.market, draft.pairKey) !== key) return null
    set({ draft: null })
    return Date.now() - draft.at < WAITS_FOR ? draft : null
  },
  arrive: (key) => {
    set(({ open }) => ({ open: [...open, key] }))
    return () =>
      set(({ open }) => {
        const at = open.indexOf(key)
        return { open: open.filter((_, i) => i !== at) }
      })
  },
}))
