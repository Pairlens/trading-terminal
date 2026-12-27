// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody thought about a pair, and what it traded at when they did.
 *
 * On this device only, like the conversations with the assistant: what a
 * person writes to themselves about their trades is not ours to upload.
 */
import { create } from 'zustand'

import { isTokenAddress } from '@pairlens/shared/market-ref'
import { splitPairAssets } from '@/lib/pairs'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'

export type PairNote = {
  id: string
  /** What it is about, by `noteKey`. */
  about: string
  text: string
  /** Epoch ms. */
  at: number
  price: number
}

export const LONGEST_NOTE = 500
/** Of everything together. The oldest go first. */
const MOST_NOTES = 1000

const NAME = 'pair-notes'
const STORAGE_KEY = `pairlens:${NAME}`

/**
 * The pair, wherever it trades: BTC-USDT on OKX and on Kraken, and its
 * perpetual, are one thing to have an opinion about. A token's address is only
 * its own on its own chain.
 */
export function noteKey(market: string, pairKey: string): string {
  const { base, quote } = splitPairAssets(pairKey)
  const pair = `${base}-${quote}`
  return isTokenAddress(base) ? `${market} ${pair}` : pair
}

/** What came out of storage, with anything unreadable left out. */
export function readNotes(value: unknown): Array<PairNote> {
  if (!Array.isArray(value)) return []
  return value.filter((one: Partial<PairNote> | null): one is PairNote =>
    Boolean(
      one &&
      typeof one.id === 'string' &&
      typeof one.about === 'string' &&
      typeof one.text === 'string' &&
      typeof one.at === 'number' &&
      typeof one.price === 'number',
    ),
  )
}

function stored(): Array<PairNote> {
  try {
    return readNotes(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'))
  } catch {
    return []
  }
}

type PairNotesStore = {
  /** Newest first. */
  notes: Array<PairNote>
  /** False when there was no room to keep it, and then it is not kept. */
  add: (note: Omit<PairNote, 'id'>) => boolean
  remove: (id: string) => void
  /** Puts back one that was removed, in its old place. */
  restore: (note: PairNote) => void
}

export const usePairNotesStore = create<PairNotesStore>((set) => {
  /** From storage and not from memory: another window may have written. */
  const write = (step: (notes: Array<PairNote>) => Array<PairNote>) => {
    const notes = step(stored())
      .sort((a, b) => b.at - a.at)
      .slice(0, MOST_NOTES)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes))
    } catch {
      return false
    }
    set({ notes })
    emitWrite(NAME, notes)
    return true
  }
  return {
    notes: stored(),
    add: (note) =>
      write((notes) => [
        {
          ...note,
          text: note.text.slice(0, LONGEST_NOTE),
          id: crypto.randomUUID(),
        },
        ...notes,
      ]),
    remove: (id) => void write((notes) => notes.filter((one) => one.id !== id)),
    restore: (note) =>
      void write((notes) => [
        note,
        ...notes.filter((one) => one.id !== note.id),
      ]),
  }
})

onHydrate((key, value) => {
  if (key === NAME) usePairNotesStore.setState({ notes: readNotes(value) })
})
