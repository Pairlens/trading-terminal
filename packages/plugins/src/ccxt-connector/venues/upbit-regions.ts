// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit Global's regional hosts, for ccxt.
 *
 * Upbit Global runs three separate exchanges, not three mirrors, each with its
 * own market list and its own fiat quote. Which one a country gets is said in
 * our own library, so both ways to Upbit ask the same one. ccxt ships the
 * KOREAN host (`api.upbit.com`) as its `hostname` default, which is a fourth,
 * different exchange again: KRW pairs a Pairlens user has never seen. So the
 * host is always set explicitly.
 *
 * One field covers both transports: ccxt templates `{hostname}` into
 * `urls.api.public`, `urls.api.private` (`upbit.js:100-103`) AND into the Pro
 * class's `urls.api.ws` (`pro/upbit.js:31`), and both are imploded per request,
 * so `exchange.hostname = …` moves REST and the socket together.
 */
import { upbitHost } from '@pairlens/fast-exchange-connectors/upbit-hosts'

/** REST and socket host for a country, or for nobody's (''). */
export const resolveUpbitHost = (country: string): string =>
  upbitHost(country.toUpperCase() || null)
