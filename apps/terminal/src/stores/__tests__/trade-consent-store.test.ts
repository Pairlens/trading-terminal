// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, it } from 'bun:test'
import {
  markProposalExecuted,
  useTradeConsentStore,
  wasProposalExecuted,
} from '../trade-consent-store'
import { LEGAL_ACK_KEY, LEGAL_VERSION } from '@/lib/onboarding-state'
import { okFor } from '@/lib/orders/standing-ok'
import { COUNTRY_KEY } from '@/lib/region-settings'
import { emitWrite } from '@/lib/sync/sync-channel'

// Minimal localStorage backing. The store reads it defensively at import time
// (falls back to defaults when absent), so installing after imports is safe.
const backing = new Map<string, string>()
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, String(v))
    },
    removeItem: (k: string) => {
      backing.delete(k)
    },
    clear: () => backing.clear(),
    key: (i: number) => [...backing.keys()][i] ?? null,
    get length() {
      return backing.size
    },
  }
}

const KEY = 'pairlens:copilot:trade-consent'
const always = {
  lasts: 'always',
  until: null,
  run: null,
  evenAfterWeb: false,
} as const
const onOkx = { ...okFor('live', 'OKX'), ...always }
const onPaper = { ...okFor('paper', ''), ...always }
const store = () => useTradeConsentStore.getState()
const written = () => JSON.parse(localStorage.getItem(KEY) ?? 'null')

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem(COUNTRY_KEY, 'ES')
  localStorage.setItem(
    LEGAL_ACK_KEY,
    JSON.stringify({ version: LEGAL_VERSION, at: '2026-12-28T00:00:00.000Z' }),
  )
  useTradeConsentStore.setState({ oks: [] })
})

describe('what the assistant may order without a tap', () => {
  it('is nothing to begin with', () => {
    expect(store().covers('paper', 'okx')).toBeUndefined()
    expect(store().covers('live', 'okx')).toBeUndefined()
  })

  it('is kept, and taken back', () => {
    store().allow(onPaper)
    store().allow(onOkx)
    expect(store().covers('paper', 'binance')).toBeDefined()
    expect(store().covers('live', 'okx')).toBeDefined()
    expect(store().covers('live', 'binance')).toBeUndefined()
    expect(written()).toEqual({ oks: [onPaper, onOkx] })

    store().takeBack(okFor('live', 'okx'))
    expect(store().covers('live', 'okx')).toBeUndefined()
    expect(written()).toEqual({ oks: [onPaper] })
  })

  it('starts from what another window wrote', () => {
    localStorage.setItem(KEY, JSON.stringify({ oks: [onOkx] }))
    store().allow(onPaper)
    expect(written()).toEqual({ oks: [onOkx, onPaper] })
  })

  it('follows another window at once', () => {
    store().allow(onOkx)
    emitWrite('copilot:trade-consent', { oks: [] })
    expect(store().covers('live', 'okx')).toBeUndefined()
  })

  it('keeps what was allowed up to 0.13, which was always', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ paper: true, liveMarkets: ['okx', 7] }),
    )
    store().takeBack(okFor('live', 'kraken'))
    expect(store().oks).toEqual([onPaper, onOkx])
  })
})

describe('executed-proposal replay guard', () => {
  it('marks proposals as executed exactly once', () => {
    expect(wasProposalExecuted('p1')).toBe(false)
    markProposalExecuted('p1')
    expect(wasProposalExecuted('p1')).toBe(true)
    expect(wasProposalExecuted('p2')).toBe(false)
  })

  it('caps the ledger without losing recent entries', () => {
    for (let i = 0; i < 250; i++) markProposalExecuted(`p${i}`)
    expect(wasProposalExecuted('p249')).toBe(true)
    expect(wasProposalExecuted('p0')).toBe(false) // evicted by the ring cap
  })
})
