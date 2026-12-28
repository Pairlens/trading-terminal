// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A venue that refuses has to say so.
 *
 * ccxt hands back what it has no rule for as if it were the answer, and reads
 * it as an empty list of events. Run on ccxt's real classes, because the hole
 * is in them.
 */
import { describe, expect, it } from 'bun:test'
import { isTransportError } from '@pairlens/market-engine/errors'

import { refuseWhatIsNoAnswer } from '../exchange-host'
import { fetchPredictionEvents } from '../events'
import { OutcomeKeyMap } from '../outcome-keys'
import { OutcomeResolver } from '../outcomes'
import { kalshiPredictionVenue } from '../venues/kalshi'
import { polymarketPredictionVenue } from '../venues/polymarket'
import { memoryStorage } from './fake-exchange'
import type { PredictionVenueConfig } from '../types'

const GZIP_REQUIRED = JSON.stringify({
  error: 'gzip_required',
  hint: 'send the header Accept-Encoding: gzip.',
})
const PAGE = '<!DOCTYPE html><html><body>Contenido bloqueado</body></html>'

/** What the front page says when the venue answers everything with this. */
async function frontPage(
  venue: PredictionVenueConfig,
  answer: () => Response,
): Promise<unknown> {
  const Exchange = await venue.loadExchangeClass()
  const exchange = new Exchange({ ...venue.options, enableRateLimit: false })
  refuseWhatIsNoAnswer(exchange)
  exchange.fetchImplementation = async () => answer()
  const resolver = new OutcomeResolver(
    venue,
    new OutcomeKeyMap(venue.marketId, memoryStorage()),
  )
  return fetchPredictionEvents(exchange, { venue, resolver }, {}).then(
    (response) => response.events,
    (error: unknown) => error,
  )
}

describe('refuseWhatIsNoAnswer', () => {
  for (const venue of [polymarketPredictionVenue, kalshiPredictionVenue]) {
    it(`takes a status ccxt does not know for a refusal by ${venue.marketId}`, async () => {
      const said = await frontPage(
        venue,
        () => new Response(GZIP_REQUIRED, { status: 406 }),
      )
      expect(String(said)).toContain('406')
      expect(isTransportError(said)).toBe(true)
    })

    it(`takes a web page for no answer from ${venue.marketId}`, async () => {
      const said = await frontPage(
        venue,
        () => new Response(PAGE, { headers: { 'content-type': 'text/html' } }),
      )
      expect(String(said)).toContain('answered with a web page')
      expect(String(said)).not.toContain('bloqueado')
      expect(isTransportError(said)).toBe(true)
    })
  }

  it('leaves the errors ccxt has to ccxt', async () => {
    const said = await frontPage(
      polymarketPredictionVenue,
      () => new Response('{"error":"slow down"}', { status: 429 }),
    )
    expect((said as Error).name).toBe('RateLimitExceeded')
  })
})
