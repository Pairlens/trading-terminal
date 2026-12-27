// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One ledger of what was bought and at what price, for all open windows.
 *
 * Every window hears of every fill by itself. One that opens later has missed
 * the earlier ones, so it did not know the price of what was sold, or knew only
 * part of it. A loss closed after the first window was gone counted for
 * nothing. So a window that opens asks the others what they have seen.
 */
import { PositionLedger } from './position-ledger'
import type { Closed, LedgerNotes } from './position-ledger'

type Fill = Parameters<PositionLedger['applyFill']>

type Message = { asks: true } | { notes: LedgerNotes }

/** A channel of its own: the one for settings also writes to the account. */
const CHANNEL = 'pairlens:position-ledger'
/** After this nobody else is open. */
const ANSWER_MS = 5000

type SharedLedger = {
  applyFill: (...fill: Fill) => Closed
  close: () => void
}

let ledgerOfThisWindow: SharedLedger | null = null

/** Asked for once at the start, so that this window hears of the others. */
export function sharedLedger(): SharedLedger {
  return (ledgerOfThisWindow ??= openSharedLedger())
}

/** Only a test opens one by itself. */
export function openSharedLedger(answerMs = ANSWER_MS): SharedLedger {
  let ledger = new PositionLedger()
  /** What this window heard while it waits for the others. */
  let heard: Array<Fill> | null = []

  const channel =
    typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(CHANNEL)
  const say = (message: Message) => channel?.postMessage(message)

  function takeOver(notes: LedgerNotes) {
    if (heard === null || notes.since >= ledger.notes().since) return
    ledger = new PositionLedger(notes)
    // Fills the other one had heard of already do nothing the second time.
    for (const fill of heard) ledger.applyFill(...fill)
  }

  if (channel) {
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if ('asks' in data) say({ notes: ledger.notes() })
      else takeOver(data.notes)
    }
  }
  say({ asks: true })
  const waiting = setTimeout(() => (heard = null), answerMs)

  return {
    applyFill: (...fill) => {
      heard?.push(fill)
      return ledger.applyFill(...fill)
    },
    close: () => {
      clearTimeout(waiting)
      channel?.close()
    },
  }
}
