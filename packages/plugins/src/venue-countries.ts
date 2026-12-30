// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a venue may not be used, and why.
 *
 * No connector is ever left out for a country: people trade with Pairlens from
 * anywhere. What a country changes is what somebody who says they live there
 * can do at a venue. Its prices stay. New accounts and orders that buy or open
 * something are refused with the reason. Selling, closing and cancelling always
 * work, because nobody may be locked inside a position.
 *
 * It goes by the country somebody declared in "Before you trade", never by a
 * guess from their address. Somebody who has not said gets no refusal here, and
 * places no order either.
 *
 * What earns a line: the venue's own terms leave the country out, sanctions
 * forbid dealing with it, the authorities there have blocked it, or it has no
 * licence in the European Economic Area, where it needs one. Each venue says
 * where that was read. All of it was read on 30 December 2026. A venue without
 * a line has said nothing we could find.
 *
 * A country is on the list only when all of it is. Pairlens asks for a country
 * and nothing smaller, so these are up to whoever lives there: the occupied
 * parts of Ukraine (nearly every venue), Ontario (Hyperliquid, KuCoin),
 * British Columbia (KuCoin), and those two with Alberta and Quebec
 * (Polymarket).
 */
import { isEuropean } from '@pairlens/fast-exchange-connectors/core/europe'

export type WhyNot =
  /** Nobody there may deal with it. */
  | { why: 'sanctions'; by: 'EU' | 'UK' }
  /** No licence under MiCA, the EU's law for crypto. */
  | { why: 'licence' }
  /** Another company of the same exchange is for people there. */
  | { why: 'elsewhere'; name: string }
  /** The authorities there have blocked it. Without `by` we do not know who. */
  | { why: 'blocked'; by?: string }
  /** Its own terms leave the country out. */
  | { why: 'terms' }
  /** The exchange is open to people there, its futures are not. */
  | { why: 'noFutures' }

/** The reason, with the name of the venue it is about. */
export type Closed = WhyNot & { venue: string }

type Rule = { where: (code: string) => boolean; not: WhyNot }

const among = (codes: string) => {
  const list = new Set(codes.split(' '))
  return (code: string) => list.has(code)
}
const either =
  (...tests: Array<(code: string) => boolean>) =>
  (code: string) =>
    tests.some((test) => test(code))

const terms = (codes: string): Rule => ({
  where: among(codes),
  not: { why: 'terms' },
})
const noFutures = (where: Rule['where']): Rule => ({
  where,
  not: { why: 'noFutures' },
})
const elsewhere = (where: Rule['where'], name: string): Rule => ({
  where,
  not: { why: 'elsewhere', name },
})
const blockedBy = (list: Record<string, string | null>): Array<Rule> =>
  Object.entries(list).map(([code, by]) => ({
    where: (asked) => asked === code,
    not: { why: 'blocked', ...(by === null ? {} : { by }) },
  }))

// Places

/** Islands with a code of their own where the law of the EU applies. */
const EU_ISLANDS = among('GP GF MQ RE YT MF AX')
/** In the European Economic Area and not in the EU. */
const NOT_IN_THE_EU = among('IS LI NO')
const EUROPE = either(isEuropean, EU_ISLANDS)
const EU: Rule['where'] = (code) => EUROPE(code) && !NOT_IN_THE_EU(code)
/** A rule about the United States is one about these too. */
const US_ISLANDS = 'PR GU VI AS MP UM'
const US = `US ${US_ISLANDS}`

// Reasons that several venues share

/**
 * Since 1 July 2026 an exchange without a licence may take no new customers in
 * the EEA and only help those it has to sell, close and leave (ESMA,
 * ESMA75-113276571-1710, 23 June 2026). Who has one: ESMA's register, read at
 * casptracker.eu on 28 December 2026.
 */
const NO_LICENCE: Rule = { where: EUROPE, not: { why: 'licence' } }

/** Article 5ad and Annex XLV of Regulation (EU) 833/2014. */
const EU_SANCTIONS: Rule = {
  where: EU,
  not: { why: 'sanctions', by: 'EU' },
}

/** okx.com/help/risk-compliance-disclosure, section 3, 14 November 2026. */
const OKX = [terms(`AF CA CU HK IR IN JP MY NP KP SY UZ ${US_ISLANDS}`)]

/**
 * binance.com/en/legal/list-of-prohibited-countries, 5 January 2026. No licence
 * in the EEA: deposits and new orders ended there on 1 July 2026. Somebody in
 * the US has Binance.US.
 */
const BINANCE = [terms(`CA CU IR KP NL ${US_ISLANDS}`), NO_LICENCE]

/** bybit.com help center, "Service Restricted Countries", 16 October 2026. */
const BYBIT = [terms(`CN HK SG CA KP CU IR UZ SD SY ${US}`)]

/**
 * support.kraken.com, "Where is Kraken licensed or regulated?", 1 December
 * 2026.
 */
const KRAKEN = [terms('AF BY CU CD IR IQ JP LY KP RU SD SS SY')]

/**
 * The 22nd sanctions package names Peken Global Limited, from 18 December 2026
 * (Regulation 2026/2846). KuCoin EU is not on that list, but it has had no
 * trading since February, and Austria's regulator forbade its business on
 * 7 December 2026. The rest is article 17(5) of KuCoin's terms, 29 September
 * 2026.
 */
const KUCOIN = [
  EU_SANCTIONS,
  NO_LICENCE,
  terms(`SG CN HK MY KZ UZ RU BY ${US}`),
]

const VENUES: Record<string, { name: string; rules: Array<Rule> }> = {
  okx: { name: 'OKX', rules: OKX },
  // The same page: no derivatives there. It names Australia too, where OKX has
  // a company of its own that lets professionals trade them.
  'okx-futures': { name: 'OKX', rules: [...OKX, noFutures(among('GB BR KR'))] },

  binance: { name: 'Binance', rules: BINANCE },
  // Hong Kong and Australia: Binance's notices of 6 and 19 August 2021.
  'binance-futures': {
    name: 'Binance',
    rules: [noFutures(among(`HK AU ${US}`)), ...BINANCE],
  },

  bybit: { name: 'ByBit', rules: BYBIT },
  // ByBit EU, which has their accounts, has coins only.
  'bybit-futures': { name: 'ByBit', rules: [...BYBIT, noFutures(isEuropean)] },

  kraken: { name: 'Kraken', rules: KRAKEN },
  // The same page. In the United Kingdom professionals may.
  'kraken-futures': {
    name: 'Kraken',
    rules: [...KRAKEN, noFutures(among('CA AE'))],
  },

  kucoin: { name: 'KuCoin', rules: KUCOIN },
  'kucoin-futures': { name: 'KuCoin', rules: KUCOIN },

  // gate.com/legal/user-agreement, clause 2.5. Gate EU (Malta) and Gate US have
  // other pairs, other books and other keys.
  gate: {
    name: 'Gate',
    rules: [
      elsewhere(EUROPE, 'Gate EU'),
      elsewhere(among('US'), 'Gate US'),
      terms(
        `CN SG CA HK MY CU IR KP SD GB MM VE UZ IN ID JP AR KH AE TH KR PH PK VN RU BY ${US_ISLANDS}`,
      ),
    ],
  },

  // bitget.com/terms/legal/12560603875153, 18 December 2026: all of the EEA
  // since then, where Bitget EU (Austria) has the licence.
  bitget: {
    name: 'Bitget',
    rules: [
      elsewhere(EUROPE, 'Bitget EU'),
      terms(
        `AF BY CA CF CU CD GW HT HK IR IQ JP KZ LB LY MY KP RU SG SO SS SD TH AE YE ${US}`,
      ),
    ],
  },

  // MEXC's user agreement, 9 December 2026. France and the Netherlands are in
  // it by name, France with what belongs to it overseas.
  mexc: {
    name: 'MEXC',
    rules: [
      terms(
        `CN SG HK CA GB JE GG IM KP CU SD IR MY JP KZ RU BY NL FR GP GF MQ RE YT PM BL MF PF NC WF TF ${US}`,
      ),
      NO_LICENCE,
    ],
  },

  // The 21st package names Huobi Global SA, from 23 August 2026 (Regulation
  // 2026/1848), and the UK did on 26 May 2026. The rest is clause 1.2 of HTX's
  // user agreement, September 2026, which leaves out the whole EU as well.
  htx: {
    name: 'HTX',
    rules: [
      EU_SANCTIONS,
      { where: among('GB'), not: { why: 'sanctions', by: 'UK' } },
      NO_LICENCE,
      terms(`CN HK SG RU CU IR KP SD SY VE MM ${US}`),
    ],
  },

  // help.crypto.com, "Spot Trading Geo-Restrictions".
  cryptocom: {
    name: 'Crypto.com',
    rules: [
      terms(
        'AF BD BO BI CF CD CU EC ER GN GW HK IR IQ KG LB LY ML MT MM NA NP KP PW CN RU SO SS SD SY VE YE ZW',
      ),
    ],
  },

  // Bitfinex's terms of service, 12 August 2026.
  bitfinex: {
    name: 'Bitfinex',
    rules: [terms(`CA GB JP KP IR SY CU ${US}`), NO_LICENCE],
  },

  upbit: { name: 'Upbit', rules: [NO_LICENCE] },

  // support.bitvavo.com, "In which countries can I use Bitvavo?": it names
  // where it is open, so everywhere else it is not.
  bitvavo: {
    name: 'Bitvavo',
    rules: [
      {
        where: (code) =>
          !among(
            'AT BE BG CZ DK EE FI FR DE HU IS IE IT LV LT LU MT NL NO PL PT RO SK SI ES SE ' +
              'GP GF MQ YT RE CW SX BQ AW',
          )(code),
        not: { why: 'terms' },
      },
    ],
  },

  // Its terms of use, 1.6, 15 June 2026.
  hyperliquid: { name: 'Hyperliquid', rules: [terms(US)] },

  // Section VI of Kalshi's member agreement, then who has blocked it. In Spain
  // it was fined on top, and shut out for four years, on 4 December 2026.
  kalshi: {
    name: 'Kalshi',
    rules: [
      terms(
        'AF DZ AO AU BY BE BO BG BF CM CA CF CI CU CD ET FR HT HU IN IR IQ IE IT KE LA LB LY ML MC MZ ' +
          'MM NA NZ NI NE KP CN PL PT RU SG SO SS SD CH SY TW TH UA AE GB VE YE ZW',
      ),
      ...blockedBy({
        ES: 'DGOJ',
        BR: 'Anatel',
        CZ: null,
        LV: null,
        RO: 'ONJN',
        CY: null,
        GR: null,
      }),
    ],
  },

  // docs.polymarket.com/api-reference/geoblock and its help center, then who
  // has blocked it.
  polymarket: {
    name: 'Polymarket',
    rules: [
      terms(
        'IR SY CU KP AR AU BY BE BI BR CF CD ET FR DE IQ IT LB LY MM NZ NI PL RU SG SK SI SO SS SD TW ' +
          `TH GB VE YE ZW IE JP NL KR ${US}`,
      ),
      ...blockedBy({
        ES: 'DGOJ',
        CH: 'Gespa',
        RO: 'ONJN',
        PT: 'SRIJ',
        HU: 'SZTFH',
        CZ: 'Ministry of Finance',
        LT: 'Gaming Control Authority',
        LV: 'Lotteries and Gambling Supervisory Inspection',
        CY: 'National Betting Authority',
        GR: 'Hellenic Gaming Commission',
        UA: 'NKEK',
        CO: 'Coljuegos',
        IN: 'MeitY',
        ID: 'Komdigi',
        TR: 'National Lottery Administration',
      }),
    ],
  },
}

/** Every venue that some country is closed at. */
export const VENUES_WITH_RULES = Object.keys(VENUES)

/**
 * Why somebody from there opens no account and no position at this venue, or
 * null when nothing we know of stops them. `country` is an ISO code, and an
 * empty one is "not said".
 */
export function whyNot(market: string, country: string): Closed | null {
  const code = country.toUpperCase()
  // People write both, and the list of countries has one.
  const asked = code === 'UK' ? 'GB' : code
  const venue = VENUES[market]
  if (asked === '' || venue === undefined) return null
  const rule = venue.rules.find(({ where }) => where(asked))
  return rule ? { ...rule.not, venue: venue.name } : null
}

/**
 * Whether somebody there may still practise. Where only the futures are closed
 * the exchange itself is open to them, and on paper nothing is traded. Where
 * the exchange is closed there is no account to practise with either.
 */
export const mayPractise = (reason: WhyNot): boolean =>
  reason.why === 'noFutures'

/** BASE-QUOTE-SETTLE. An outcome can have three parts too: KXBTCD-26AUG15-T53. */
const isPerpetual = (pair: string): boolean => {
  const [, quote, settle] = pair.split('-')
  return settle !== undefined && settle === quote
}

/**
 * Does this order buy or open something? What closes a position does not, and
 * neither does selling what somebody holds. On futures a sell without
 * `reduceOnly` opens a short.
 */
export const opensSomething = (order: {
  pair: string
  side: string
  reduceOnly?: boolean | undefined
}): boolean =>
  order.reduceOnly !== true &&
  (order.side !== 'sell' || isPerpetual(order.pair))

/** The reason in English, for whoever has no screen to say it on. */
export function sayWhyNot({ venue, ...reason }: Closed): string {
  switch (reason.why) {
    case 'sanctions':
      return `${reason.by === 'EU' ? 'The European Union' : 'The United Kingdom'} has sanctioned ${venue}, so nobody there may trade on it.`
    case 'licence':
      return `${venue} has no licence under MiCA, the EU's law for crypto, so it may take no new business there.`
    case 'elsewhere':
      return `People there use ${reason.name}, an exchange of its own that Pairlens does not connect to yet.`
    case 'blocked':
      return `The authorities there${reason.by ? ` (${reason.by})` : ''} have blocked ${venue}.`
    case 'terms':
      return `${venue}'s own terms leave that country out.`
    case 'noFutures':
      return `${venue}: accounts from there trade coins and no futures. Paper trading still works.`
  }
}
