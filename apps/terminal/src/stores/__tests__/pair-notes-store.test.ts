// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, it } from 'bun:test'

const saved = new Map<string, string>()
let full = false
globalThis.localStorage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (full) throw new Error('QuotaExceededError')
    saved.set(key, value)
  },
  removeItem: (key: string) => void saved.delete(key),
  clear: () => saved.clear(),
  key: () => null,
  length: 0,
}

const { LONGEST_NOTE, noteKey, readNotes, usePairNotesStore } =
  await import('../pair-notes-store')

const note = { about: 'BTC-USDT', text: 'Holds until Friday.', price: 49_408 }

beforeEach(() => {
  full = false
  saved.clear()
  usePairNotesStore.setState({ notes: [] })
})

describe('noteKey', () => {
  it('is one pair on every exchange, and in its perpetual', () => {
    expect(noteKey('okx', 'BTC-USDT')).toBe('BTC-USDT')
    expect(noteKey('kraken', 'BTC-USDT')).toBe('BTC-USDT')
    expect(noteKey('okx-futures', 'BTC-USDT-USDT')).toBe('BTC-USDT')
  })

  it('keeps an address to its own chain', () => {
    const address = '0x6982508145454ce325ddbe47a25d4ec3d2311933'
    expect(noteKey('ethereum', `${address}-WETH`)).not.toBe(
      noteKey('base', `${address}-WETH`),
    )
  })
})

describe('the notes', () => {
  it('are newest first, and come back where they were', () => {
    const { add, remove, restore } = usePairNotesStore.getState()
    add({ ...note, at: 1 })
    add({ ...note, at: 3 })
    add({ ...note, at: 2 })
    const [, middle] = usePairNotesStore.getState().notes
    expect(middle.at).toBe(2)
    remove(middle.id)
    expect(usePairNotesStore.getState().notes.map(({ at }) => at)).toEqual([
      3, 1,
    ])
    restore(middle)
    expect(usePairNotesStore.getState().notes.map(({ at }) => at)).toEqual([
      3, 2, 1,
    ])
  })

  it('add to what another window wrote', () => {
    saved.set(
      'pairlens:pair-notes',
      JSON.stringify([{ ...note, id: 'theirs', at: 5 }]),
    )
    usePairNotesStore.getState().add({ ...note, at: 6 })
    expect(usePairNotesStore.getState().notes).toHaveLength(2)
  })

  it('say when there was no room', () => {
    full = true
    expect(usePairNotesStore.getState().add({ ...note, at: 1 })).toBe(false)
    expect(usePairNotesStore.getState().notes).toHaveLength(0)
  })

  it('are cut at the longest, and unreadable ones are left out', () => {
    usePairNotesStore
      .getState()
      .add({ ...note, text: 'a'.repeat(LONGEST_NOTE + 50), at: 1 })
    expect(usePairNotesStore.getState().notes[0].text).toHaveLength(
      LONGEST_NOTE,
    )
    expect(readNotes([null, { id: 1 }, 'x'])).toEqual([])
    expect(readNotes({})).toEqual([])
  })
})
