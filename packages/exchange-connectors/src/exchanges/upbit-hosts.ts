// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Where Upbit is, by country: it runs an exchange of its own in each, with other
 * pairs and other keys. In a file of its own, so that whoever only wants to know
 * this gets no more.
 *
 * Indonesia is where everybody else goes. It has the most pairs, and its books in
 * BTC and USDT are the ones that all of Upbit but Singapore trades in. Held next
 * to each other on 30 December 2026: 497 pairs there, 266 in Thailand and 13 in
 * Singapore, where the last bitcoin for USDT had changed hands the day before.
 */

const HOSTS: Partial<Record<string, string>> = {
  SG: 'sg-api.upbit.com',
  TH: 'th-api.upbit.com',
}

/** It moved here from id-api.upbit.com on 25 November 2026. */
const INDONESIA = 'api.upbit.co.id'

export const upbitHost = (country: string | null): string =>
  HOSTS[country?.toUpperCase() ?? ''] ?? INDONESIA
