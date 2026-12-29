// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Keys that place an order.
 *
 * ⇧B and ⇧S press the button of the ticket on screen, ⇧X cancels what waits on
 * its pair, and ⇧1 to ⇧4 pick one of its quick amounts. A key never carries an
 * order of its own: side aside, what leaves is what the ticket says, through
 * the ticket's own checks and limits.
 *
 * Which is why a ticket has to be in sight. An order read off a panel that is
 * behind another tab, scrolled away or under a dialog is one nobody saw, so
 * then nothing is sent and a message says so.
 *
 * They are off until somebody says yes, once, on this device: the setting is
 * not synced. The first press only asks.
 */
import { OVERLAY_SELECTOR } from '@/lib/chart-shortcuts'
import i18n from '@/lib/i18n'
import { eventMatchesCommand } from '@/lib/keybindings/store'
import { toast } from '@/lib/messages'
import { isTerminalLocked } from '@/lib/security/lock-store'
import { createSyncedSetting } from '@/lib/settings/synced-setting'
import { requestTradingSetup } from '@/lib/trading-readiness'

export const orderKeys = createSyncedSetting<boolean>('order-keys', false)

/** "Before you trade" comes first, as in front of any other order. */
export async function turnOnOrderKeys(): Promise<boolean> {
  if (!(await requestTradingSetup('order'))) return false
  orderKeys.set(true)
  return true
}

export const AMOUNT_COMMANDS = [
  'trade.amount.1',
  'trade.amount.2',
  'trade.amount.3',
  'trade.amount.4',
] as const

export type OrderKey =
  | { does: 'buy' | 'sell' | 'cancel' }
  /** Which of the ticket's quick amounts, counted from 0. */
  | { does: 'amount'; place: number }

export function orderKeyOf(event: KeyboardEvent): OrderKey | null {
  if (eventMatchesCommand(event, 'trade.buy')) return { does: 'buy' }
  if (eventMatchesCommand(event, 'trade.sell')) return { does: 'sell' }
  if (eventMatchesCommand(event, 'trade.cancelOrders')) {
    return { does: 'cancel' }
  }
  const place = AMOUNT_COMMANDS.findIndex((id) =>
    eventMatchesCommand(event, id),
  )
  return place < 0 ? null : { does: 'amount', place }
}

// ── The tickets on screen ──

export type OrderTicket = {
  /** Read when a key lands: a ticket draws another root when it is locked. */
  root: () => HTMLElement | null
  /** Whether there is an account an order could go to. */
  ready: () => boolean
  send: (side: 'buy' | 'sell') => void
  cancelWaiting: () => void
  pickAmount: (place: number) => void
}

const tickets: Array<OrderTicket> = []
const watching = new Set<() => void>()
let touched: OrderTicket | null = null
/** Whose keys they are, for the caps on the ticket. */
let owner: OrderTicket | null = null

/**
 * One ticket in sight has the keys. Of several it is the one last clicked, and
 * without a click none has them: guessing would be an order somewhere else.
 */
export function whoseKeys(
  all: ReadonlyArray<OrderTicket>,
  last: OrderTicket | null,
  seen: (ticket: OrderTicket) => boolean,
): OrderTicket | 'none' | 'several' {
  const visible = all.filter(seen)
  if (visible.length <= 1) return visible[0] ?? 'none'
  return last && visible.includes(last) ? last : 'several'
}

/** Whether any of it can be seen, asked of the page itself. */
function inSight({ root }: OrderTicket): boolean {
  const node = root()
  if (!node) return false
  const box = node.getBoundingClientRect()
  const left = Math.max(0, box.left)
  const right = Math.min(window.innerWidth, box.right)
  const top = Math.max(0, box.top)
  const bottom = Math.min(window.innerHeight, box.bottom)
  if (right <= left || bottom <= top) return false
  for (const down of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    for (const across of [0.2, 0.5, 0.8]) {
      const at = document.elementFromPoint(
        left + (right - left) * across,
        top + (bottom - top) * down,
      )
      if (at && node.contains(at)) return true
    }
  }
  return false
}

function settleOwner() {
  // The only ticket keeps its caps while a dialog is over it.
  const found =
    tickets.length === 1 ? tickets[0] : whoseKeys(tickets, touched, inSight)
  const next = typeof found === 'string' ? null : found
  if (next === owner) return
  owner = next
  for (const tell of watching) tell()
}

function onTouch(event: Event) {
  const { target } = event
  if (tickets.length < 2 || !(target instanceof Node)) return
  touched = tickets.find((t) => t.root()?.contains(target)) ?? touched
  // A click may have brought another tab to the front: look once it has.
  requestAnimationFrame(settleOwner)
}

export function addOrderTicket(ticket: OrderTicket): () => void {
  tickets.push(ticket)
  if (tickets.length === 1) {
    window.addEventListener('click', onTouch, true)
    window.addEventListener('focusin', onTouch)
  }
  settleOwner()
  return () => {
    tickets.splice(tickets.indexOf(ticket), 1)
    if (touched === ticket) touched = null
    if (tickets.length === 0) {
      window.removeEventListener('click', onTouch, true)
      window.removeEventListener('focusin', onTouch)
    }
    settleOwner()
  }
}

export function watchKeyOwner(tell: () => void): () => void {
  watching.add(tell)
  return () => watching.delete(tell)
}

export const hasTheKeys = (ticket: OrderTicket): boolean => owner === ticket

// ── A key lands ──

/** One message for every press that sent nothing: the next replaces the last. */
export function nothingSent(reason: string): void {
  toast.warning(i18n.t('orderKeys.nothingSent'), {
    id: 'order-keys',
    description: reason,
  })
}

/** What a number field would do with it: write it, or move around in it. */
function typesANumber(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false
  if (event.key.length === 1) return /[\d.,+\-eE]/.test(event.key)
  // F1 and the like are nobody's to type.
  return !/^F\d+$/.test(event.key)
}

/**
 * Whether the key was meant for something else: a word being written, a menu,
 * a dialog. The ticket's own number fields let through what they cannot take,
 * because the amount is where the cursor is when somebody wants to buy.
 */
function meantForAnother(event: KeyboardEvent): boolean {
  const { target } = event
  if (!(target instanceof HTMLElement)) return false
  const home = tickets.find((t) => t.root()?.contains(target))
  if (target.isContentEditable || /^(TEXTAREA|SELECT)$/.test(target.tagName)) {
    return true
  }
  if (target instanceof HTMLInputElement) {
    if (!home || target.type !== 'number') return true
    if (typesANumber(event)) return true
  }
  const over = target.closest(OVERLAY_SELECTOR)
  return over !== null && !(home && over.contains(home.root()))
}

export function onOrderKey(event: KeyboardEvent, ask: () => void): void {
  // `isTrusted`: a person's key, not one that a script made up.
  if (event.defaultPrevented || !event.isTrusted || event.isComposing) return
  if (isTerminalLocked()) return
  const key = orderKeyOf(event)
  if (!key || meantForAnother(event)) return

  const on = orderKeys.get()
  const ticket = whoseKeys(tickets, touched, inSight)
  if (typeof ticket === 'string') {
    // An amount alone sends nothing, so there is nothing to explain.
    if (event.repeat || key.does === 'amount') return
    if (!on) {
      // Keys that nobody turned on are quiet where there is no ticket.
      if (ticket === 'several') {
        event.preventDefault()
        ask()
      }
      return
    }
    event.preventDefault()
    nothingSent(
      i18n.t(
        ticket === 'several'
          ? 'orderKeys.severalTickets'
          : 'orderKeys.noTicket',
      ),
    )
    return
  }
  event.preventDefault()
  // Held down, a key repeats thirty times a second.
  if (event.repeat) return
  if (key.does === 'amount') ticket.pickAmount(key.place)
  // Without an account there is nothing to allow yet, and the ticket says so.
  else if (!on && ticket.ready()) ask()
  else if (key.does === 'cancel') ticket.cancelWaiting()
  else ticket.send(key.does)
}
