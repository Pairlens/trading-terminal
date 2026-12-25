// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One outcome, one name.
 *
 * A page opened for the second time knows its outcome by token id and starts
 * the stream with that, while the event is still being fetched. ccxt gave the
 * outcome one name from the token id and another from the event, and the book
 * was delivered under a name nobody was waiting for: "Loading order book…", for
 * good, on every reload. Driven against ccxt's own class, since the names are
 * its doing.
 */
import { describe, expect, it } from 'bun:test'

import {
  browsePolymarketEvents,
  polymarketPredictionVenue,
} from '../venues/polymarket'

const event = {
  id: '30829',
  slug: 'democratic-presidential-nominee-2028',
  title: 'Democratic Presidential Nominee 2028',
}

function market(name: string, yes: string, no: string) {
  return {
    id: yes,
    conditionId: `0x${yes}`,
    slug: `will-${name}-win-the-nomination`,
    question: `Will ${name} win the nomination?`,
    active: true,
    closed: false,
    outcomes: '["Yes", "No"]',
    outcomePrices: '["0.2", "0.8"]',
    clobTokenIds: JSON.stringify([yes, no]),
  }
}

const ossoff = market('jon-ossoff', '7001', '7002')
const newsom = market('gavin-newsom', '5401', '5402')

/** Gamma: a market asked for by token names its event, and so do listings. */
async function exchange() {
  const Exchange = await polymarketPredictionVenue.loadExchangeClass()
  const made = new Exchange({ enableRateLimit: false })
  made.fetchImplementation = async (input) => {
    const { pathname, searchParams } = new URL(String(input))
    if (pathname === '/events') {
      return Response.json([{ ...event, markets: [ossoff, newsom] }])
    }
    const tokens = searchParams.getAll('clob_token_ids')
    return Response.json(
      [ossoff, newsom]
        .filter(({ id }) => tokens.includes(id))
        .map((row) => ({ ...row, events: [event] })),
    )
  }
  return made as typeof made & {
    loadOutcome: (id: string) => Promise<{ outcome: string }>
    loadOutcomes: (ids: Array<string>) => Promise<unknown>
    safeOutcome: (id: string) => { outcome: string }
  }
}

describe('the name of a Polymarket outcome', () => {
  it('is the same before and after its event is loaded', async () => {
    const venue = await exchange()
    const { outcome } = await venue.loadOutcome('7001')
    expect(outcome).toContain('DEMOCRATIC_PRESIDENTIAL_NOMINEE_2028')

    await browsePolymarketEvents(venue, 100)
    expect(venue.safeOutcome('7001').outcome).toBe(outcome)
  })

  it('is the same for outcomes asked for together', async () => {
    const venue = await exchange()
    await venue.loadOutcomes(['7001', '5401'])
    const names = ['7001', '5401'].map((id) => venue.safeOutcome(id).outcome)

    await browsePolymarketEvents(venue, 100)
    expect(['7001', '5401'].map((id) => venue.safeOutcome(id).outcome)).toEqual(
      names,
    )
  })
})
