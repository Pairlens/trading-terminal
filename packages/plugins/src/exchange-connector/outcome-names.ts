// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pair keys for answers that are only a number at their exchange.
 *
 * Polymarket calls each one by 77 digits. A link or a watchlist should say what
 * it is about, so its key is made of words: those of the event, of the question
 * and of the answer. Words that carry nothing are left out, which cannot be
 * undone. So every key is kept with its number, and one this device has never
 * seen is searched for at the exchange.
 *
 * How the words are shortened came from ccxt and may not change: people have
 * saved these keys, and another one would lose what is on their watchlist.
 * `outcome-names.test.ts` has some of them.
 */

import type {
  Market,
  PredictionEvent,
} from '@pairlens/fast-exchange-connectors'

/** What an answer is called at its exchange, and in words. */
export type Named = { id: string; name: string }

export type NamesStorage = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export type OutcomeNames = {
  /** Its pair key, which finds it again from now on. */
  keyOf: (answer: Named) => string
  /** Its number. Null when the exchange lists nothing with this key. */
  idOf: (key: string) => string | null | Promise<string | null>
}

// Words

/** In this order, and inside of longer words too. */
const SHORTER = [
  ['federal-reserve', 'fed'],
  ['interest-rates', 'rates'],
  ['interest-rate', 'rate'],
  ['basis-points', 'bps'],
  ['basis-point', 'bp'],
  ['executive-order', 'eo'],
  ['united-states', 'us'],
  ['united-kingdom', 'uk'],
  ['european-union', 'eu'],
  ['artificial-intelligence', 'ai'],
  ['republican-party', 'gop'],
  ['democratic-party', 'dems'],
  ['stock-market', 'market'],
  ['price-target', 'pt'],
  ['market-cap', 'mcap'],
  ['increase', 'hike'],
  ['decrease', 'cut'],
  ['higher', 'up'],
  ['lower', 'down'],
  ['greater', 'gt'],
  ['less', 'lt'],
  ['million', 'm'],
  ['billion', 'b'],
  ['trillion', 't'],
  ['percent', 'pct'],
] as const

const SAY_NOTHING = new Set(
  (
    'will the a an after before in at by of there be to or and for on its ' +
    'that this from with as is are was were how many who what when where ' +
    'which much'
  ).split(' '),
)

const shorten = (slug: string): string =>
  SHORTER.reduce(
    (words, [long, short]) => words.replaceAll(long, short),
    slug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
  )
    .split('-')
    .filter((word) => word !== '' && !SAY_NOTHING.has(word))
    .join('-')

/** A key as people type it, or as one was kept before. */
const tidy = (key: string): string =>
  key.trim().replace(/[_:]/g, '-').toUpperCase()

/** The name is the event, the question and the answer, with slashes between. */
export function keyOfName(name: string): string {
  const [event = '', question = '', ...rest] = name.split('/')
  const [about, asks] = [shorten(event), shorten(question)]
  const label = rest.join('/')
  return tidy(
    [
      about === '' || about === asks ? asks : `${about}-${asks}`,
      // No word is left out of an answer: "Up or Down" stays that.
      label.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || label,
    ].join('-'),
  )
}

/** For the second of two answers whose words came out the same. */
const withNumber = (key: string, id: string): string => `${key}-${id.slice(-6)}`

/**
 * A game or an hour of bitcoin is one question at an address without words to
 * leave out, so all but the last word of its key is that address. No search
 * finds those: their titles say it in other words.
 */
const addressIn = (key: string): string =>
  key.split('-').slice(0, -1).join('-').toLowerCase()

/**
 * What to search for, the least first. The search reads the titles of events,
 * and only the first words of a key are of one: two of them found all six
 * events tried on 15 August 2026, and all twelve words found none. Finding too
 * much does no harm, because only the very same key counts.
 */
export function searchesFor(key: string): Array<string> {
  // A year or a price is in no title.
  const words = tidy(key)
    .split('-')
    .filter((word) => /[A-Z]/.test(word))
    .map((word) => word.toLowerCase())
  if (words.length === 0) return []
  const lengths = [2, 3, 4, 6].filter((length) => length < words.length)
  return [...lengths, words.length].map((length) =>
    words.slice(0, length).join(' '),
  )
}

// What this device remembers

const placeOf = (marketId: string) => `pairlens:prediction-names:${marketId}`
/** Where the versions up to 0.15.0 kept them, as the number alone. */
const oldPlaceOf = (marketId: string) =>
  `pairlens:prediction-outcomes:${marketId}`

/** Only what somebody has opened, so this is years of it. */
const MOST = 2_000

function onThisDevice(): NamesStorage | null {
  try {
    const { localStorage } = globalThis as { localStorage?: NamesStorage }
    return typeof localStorage?.getItem === 'function' ? localStorage : null
  } catch {
    // Some frames may not even look at it.
    return null
  }
}

function readKept<T>(
  storage: NamesStorage | null,
  place: string,
  isOne: (value: unknown) => value is T,
): Array<[key: string, value: T]> {
  try {
    const kept: unknown = JSON.parse(storage?.getItem(place) ?? '{}')
    return Object.entries(kept ?? {}).filter((each): each is [string, T] =>
      isOne(each[1]),
    )
  } catch {
    return []
  }
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value !== ''
const isNamed = (value: unknown): value is Named => {
  const { id, name } = (value ?? {}) as Partial<Named>
  return isText(id) && isText(name)
}

// The names

/** A key nobody had an answer for is not searched for again right away. */
const MISSING_MS = 60_000

export function createOutcomeNames({
  marketId,
  storage = onThisDevice(),
  search,
  open,
  lookUp,
}: {
  marketId: string
  storage?: NamesStorage | null
  search: (text: string) => Promise<Array<PredictionEvent>>
  /** The event at this address, or none. */
  open: (address: string) => Promise<Array<PredictionEvent>>
  /** The answer with this number, or null. */
  lookUp: (id: string) => Promise<Market | null>
}): OutcomeNames {
  const known = new Map<string, Named>()
  /** The other way round, for lists that come again every minute. */
  const keys = new Map<string, string>()
  const kept = new Set<string>()
  /** Kept by this device, and not heard of since it started. */
  const unsure = new Set<string>()
  const searching = new Map<string, Promise<string | null>>()
  const missing = new Map<string, number>()

  const learn = (key: string, answer: Named): void => {
    known.set(key, answer)
    keys.set(answer.name, key)
    unsure.delete(key)
  }

  let isRead = false
  const readAll = (): void => {
    if (isRead) return
    isRead = true
    for (const [key, answer] of readKept(storage, placeOf(marketId), isNamed)) {
      learn(key, answer)
      kept.add(key)
      unsure.add(key)
    }
  }

  /** Another window keeps what it opens in the same place, so nothing is lost. */
  const keep = (key: string, answer: Named): void => {
    if (kept.has(key)) return
    kept.add(key)
    const all = readKept(storage, placeOf(marketId), isNamed).filter(
      ([there]) => there !== key,
    )
    all.push([key, answer])
    try {
      storage?.setItem(
        placeOf(marketId),
        JSON.stringify(Object.fromEntries(all.slice(-MOST))),
      )
    } catch {
      // Full, or not allowed. It is still known until the app closes.
    }
  }

  const keyOf = ({ id, name }: Named): string => {
    readAll()
    const there = keys.get(name)
    if (there) {
      unsure.delete(there)
      // The same answer. Its number can have changed since.
      if (known.get(there)?.id !== id) {
        kept.delete(there)
        learn(there, { id, name })
      }
      return there
    }
    const words = keyOfName(name)
    const key = known.has(words) ? withNumber(words, id) : words
    learn(key, { id, name })
    return key
  }

  const find = async (key: string): Promise<string | null> => {
    const [, old] =
      readKept(storage, oldPlaceOf(marketId), isText).find(
        ([there]) => there === key,
      ) ?? []
    const before = old ? await lookUp(old) : null
    if (before && keyOfName(before.base) === key) {
      learn(key, { id: before.id, name: before.base })
      return before.id
    }
    const places = [
      () => open(addressIn(key)),
      ...searchesFor(key).map((text) => () => search(text)),
    ]
    for (const look of places) {
      const found = (await look()).flatMap(({ markets }) =>
        markets.flatMap(({ outcomes }) =>
          outcomes.filter(({ id, name }) => {
            const words = keyOfName(name)
            return key === words || key === withNumber(words, id)
          }),
        ),
      )
      const [one] = found
      if (!one) continue
      // Two that nobody can tell apart. A guess could be the wrong one.
      if (found.some(({ id }) => id !== one.id)) return null
      learn(key, { id: one.id, name: one.name })
      return one.id
    }
    return null
  }

  /**
   * The number this device kept, when its exchange still has it. The versions
   * 0.16.0 and 0.16.1 kept some at Polymarket that lead nowhere. Whoever asks
   * goes on to the same question, whose answer the library has by then.
   */
  const findKept = async (key: string, id: string): Promise<string | null> => {
    const there = await lookUp(id).catch(() => undefined)
    if (there === undefined) return id
    unsure.delete(key)
    if (there) return id
    kept.delete(key)
    return find(key)
  }

  return {
    keyOf,
    idOf: (asked) => {
      readAll()
      const key = tidy(asked)
      // A number is what its exchange calls it.
      if (/^\d+$/.test(key)) return key
      const there = known.get(key)
      if (there && !unsure.has(key)) {
        keep(key, there)
        return there.id
      }
      if ((missing.get(key) ?? 0) > Date.now()) return null
      const underway = searching.get(key)
      if (underway) return underway
      const search = (there ? findKept(key, there.id) : find(key))
        .then((id) => {
          const answer = known.get(key)
          if (answer) keep(key, answer)
          if (id === null) missing.set(key, Date.now() + MISSING_MS)
          return id
        })
        .finally(() => searching.delete(key))
      searching.set(key, search)
      return search
    },
  }
}
