// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The companies, funds and coins a report names, found in its sentences.
 *
 * A name that can be pressed has to be the right one: whoever reads about
 * Airbus (AIR) and lands on the chart of AAR has been told something wrong.
 * So the writer says what each symbol stands for, and in a report without
 * that list a symbol in brackets counts only when the name in front of it is
 * the company we know by it. What nobody can be sure of stays a word.
 */
import { stockName } from '@pairlens/plugins/catalog'

import { companyName } from './companies'
import { coinKind, isFund } from './kinds'
import { baseOf } from './subject'
import type { AskAbout, AskInstrument } from './ask'
import type { NamedThing, ResearchReport } from './report'

const words = (list: string) => list.trim().split(/\s+/)

/** Something a report names, and where it is known from. */
export type Thing = NamedThing & {
  key: string
  /** The one the report was made with. The others have no venue yet. */
  member?: AskInstrument
  /** Only with its symbol next to it. The name alone could mean anything. */
  together?: boolean
}

/** A name in a sentence, a symbol, or both. */
export type Mention = {
  thing: Thing
  name?: string
  symbol?: string
  /** All of it, as it is written there. */
  text: string
}
export type Piece = string | Mention

// ── What is known ────────────────────────────────────────────────────

/** Coins that are nothing else in any sentence, symbol and name. */
const COINS = Object.entries({
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  XRP: 'XRP',
  BNB: 'BNB',
  DOGE: 'Dogecoin',
  ADA: 'Cardano',
  LTC: 'Litecoin',
  HYPE: 'Hyperliquid',
  LINK: 'Chainlink',
  XMR: 'Monero',
})

/** What people call it, for the ones everybody knows. */
export const coinName = (symbol: string): string | null =>
  COINS.find(([known]) => known === symbol.toUpperCase())?.[1] ?? null

/** Symbols that are also written in capitals for another reason. */
const ALSO_WORDS = new Set(
  words(`
    ACT AIR ALL ARE BIL CAN CAT CEO CONY CORN CPI DAY DUST ETF FED FIG FOR GDP
    HACK HAS ICE IPO JETS KEY LIT LOW MOAT NET NEW NOW ONE PAVE PCE QUAL SEC SEE
    TAN TIP USA
  `),
)

/** Companies called like a word, which is all it is at the start of a sentence. */
const LIKE_A_WORD = new Set(
  words(`
    Affirm Ally Arm Ball Beam Bill Block Box Bullish Circle Compass Dominion Gap
    Galaxy Gen Key Match Matador Mosaic Noble On Open Oscar Penn Progressive Range
    Rocket Sea Shell Snap Southern Strategy Target Toast Unity Upstart Viking Visa
  `),
)

/** How a model may call what we have two words for. */
const IS_COIN = /coin|token|crypto/i
const IS_STOCK = /stock|share|company|fund|et[fn]/i

const STOCK = /^[A-Z]{1,5}(?:\.[A-Z])?$/
const COIN = /^[A-Z0-9]{2,12}$/

/** What the writer sent, without what no exchange could have. */
export const namedThings = (
  sent: ReadonlyArray<{ symbol: string; name: string; is: string }>,
): Array<NamedThing> =>
  sent.flatMap(({ symbol, name, is }): Array<NamedThing> => {
    const bare = symbol.replace(/^\$/, '').toUpperCase()
    if (IS_COIN.test(is))
      return COIN.test(bare) ? [{ symbol: bare, name, is: 'coin' }] : []
    return IS_STOCK.test(is) && STOCK.test(bare)
      ? [{ symbol: bare, name, is: 'stock' }]
      : []
  })

/** Not for reading: addresses, and what a drawing is made of. */
const NO_WORDS = new Set([
  'from',
  'address',
  'chain',
  'iconUrl',
  'kind',
  'unit',
])

/** Every sentence and every label of it, and each symbol that has a name. */
function lookThrough(
  value: unknown,
  sentence: (text: string) => void,
  pair: (symbol: string, name?: string) => void,
): void {
  if (typeof value === 'string') sentence(value)
  else if (Array.isArray(value))
    for (const one of value) lookThrough(one, sentence, pair)
  else if (typeof value === 'object' && value !== null) {
    const { symbol, name, cells } = value as Record<string, unknown>
    if (typeof name === 'string') {
      if (typeof symbol === 'string') pair(symbol, name)
      // The row of a table that is called AMD.
      else if (Array.isArray(cells)) pair(name)
    }
    for (const [key, inside] of Object.entries(value))
      if (!NO_WORDS.has(key)) lookThrough(inside, sentence, pair)
  }
}

type Said = Pick<ResearchReport, 'blocks' | 'members'> & Partial<ResearchReport>

/** All that somebody can read in it. */
const saidIn = (report: Said) => {
  const { headline, summary, blocks, checks, dates, missing } = report
  const { careful, compared, plain, asked } = report
  return [
    [headline, summary, blocks, checks, dates, missing],
    [careful, compared, plain, asked?.map(({ pieces }) => pieces)],
  ]
}

const plainWord = (word: string) =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const SMALL = new Set(['', 'and', 'of', 'the', 'de'])

/** The words that say it is this one. */
const wordsOfName = (...names: ReadonlyArray<string | null>) =>
  new Set(
    names
      .flatMap((name) => name?.split(/[\s-]+/).map(plainWord) ?? [])
      .filter((word) => !SMALL.has(word)),
  )

/**
 * Where the name in front of a bracket starts: "Both Royal Caribbean (" is
 * about Royal Caribbean. Null when what stands there is not its name.
 */
function nameBefore(
  text: string,
  since: number,
  bracket: number,
  { symbol, name }: Pick<NamedThing, 'symbol' | 'name'>,
): number | null {
  const itsWords = wordsOfName(name, companyName(symbol))
  let start: number | null = null
  const run = [...text.slice(since, bracket).matchAll(/\S+/g)].slice(-6)
  for (const { 0: whole, index: at } of run.reverse()) {
    // A quote, or the stars of markdown, are in front of it and not of it.
    const word = whole.replace(/^["'“‘«([*_]+/, '')
    const index = at + whole.length - word.length
    if (!/^[\p{Lu}\p{N}&]/u.test(word) && !SMALL.has(plainWord(word))) break
    if (word.split('-').some((part) => itsWords.has(plainWord(part))))
      start = since + index
    // A comma or a full stop ends the one before it.
    if (/[,;:!?)]$/.test(word) && since + index !== start) break
  }
  return start
}

const IN_BRACKETS =
  /[(（]\s*(?:\p{Lu}[\p{L} ]{1,9}:\s*)?\$?(\p{Lu}[\p{Lu}\p{N}]{0,9}(?:\.[AB])?)\s*[)）]/gu

/** Who "(CCL)" is, behind that name. */
function introduced(text: string): Array<NamedThing> {
  return [...text.matchAll(IN_BRACKETS)].flatMap(
    ({ 1: symbol, index }): Array<NamedThing> => {
      const name = companyName(symbol)
      if (name && nameBefore(text, 0, index, { symbol, name }) !== null)
        return [{ symbol, name, is: 'stock' }]
      if (symbol.length < 3) return []
      if (isFund(symbol)) return [{ symbol, name: name ?? symbol, is: 'stock' }]
      const kind = coinKind(symbol)
      return kind === 'coin' || kind === 'macro' || ALSO_WORDS.has(symbol)
        ? []
        : [{ symbol, name: symbol, is: 'coin' }]
    },
  )
}

const stocksOnly = (about: AskAbout) =>
  about.kind === 'one'
    ? about.ref.cls === 'stocks'
    : about.kind === 'group' &&
      about.members.every(({ ref }) => ref.cls === 'stocks')

/**
 * Everything it names that somebody could look up, but not what it is about:
 * that has the whole page.
 *
 * While it is being written, a name counts from the list the writer began
 * with. One that turns up later must not change a line somebody has read.
 */
export function thingsIn(
  report: Said,
  about: AskAbout,
  finished: boolean,
): Array<Thing> {
  const things = new Map<string, Thing>()
  const own = about.kind === 'one' ? baseOf(about.ref).toUpperCase() : null
  const add = (thing: Omit<Thing, 'key'>) => {
    const key = thing.symbol.toUpperCase()
    if (key !== own && !things.has(key)) things.set(key, { ...thing, key })
  }

  for (const member of report.members) {
    const { cls } = member.ref
    // The outcomes of an event are sentences, and a collection has no symbol.
    if (cls === 'prediction' || cls === 'nft') continue
    const token = cls === 'dex' || cls === 'memecoin'
    add({
      symbol: token ? member.name : baseOf(member.ref),
      name: member.name,
      is: cls === 'stocks' ? 'stock' : 'coin',
      member,
    })
  }
  for (const thing of report.named ?? []) add(thing)
  for (const [symbol, name] of COINS) add({ symbol, name, is: 'coin' })

  const together = !finished || Boolean(report.named?.length)
  const capitals = new Set<string>()
  lookThrough(
    saidIn(report),
    (text) => {
      for (const thing of introduced(text)) add({ ...thing, together })
      for (const [found] of text.matchAll(/(?<![\p{L}\p{N}])[A-Z]{3,5}\b/gu))
        capitals.add(found)
    },
    (symbol, name) => {
      const listed = companyName(symbol)
      const its = listed ? wordsOfName(listed) : new Set<string>()
      const same = [...wordsOfName(name ?? null)].some((word) => its.has(word))
      const called = name ?? listed
      if (STOCK.test(symbol) && called && (same || stocksOnly(about)))
        add({ symbol, name: called, is: 'stock' })
      else if (COIN.test(symbol) && coinKind(symbol) !== 'coin')
        add({ symbol, name: name ?? symbol, is: 'coin' })
    },
  )
  for (const symbol of capitals)
    if (
      isFund(symbol) &&
      !ALSO_WORDS.has(symbol) &&
      coinKind(symbol) === 'coin'
    )
      add({ symbol, name: stockName(symbol) ?? symbol, is: 'stock' })
  return [...things.values()]
}

// ── In a sentence ────────────────────────────────────────────────────

/** Scripts that put something between two words. */
const LETTER =
  '\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{Script=Arabic}\\p{Script=Devanagari}\\p{N}'
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The longest first: "Royal Caribbean" is more than "Royal". */
const anyOf = (list: Iterable<string>): string =>
  [...list]
    .sort((a, b) => b.length - a.length)
    .map(escaped)
    .join('|') || '(?!)'

const spaced = (name: string) => new RegExp(`^[${LETTER}]`, 'u').test(name)

/** One word that is a name can be the start of another, or no name at all. */
function standsAlone(text: string, at: number, name: string): boolean {
  if (/\s/.test(name) || !spaced(name)) return true
  if (name.length < 3) return false
  if (/^\s+\p{Lu}\p{Ll}/u.test(text.slice(at + name.length))) return false
  const starts = /(?:^|[.!?:]["'”’)]?\s+)["'“‘(]?$/.test(text.slice(0, at))
  return !starts || !LIKE_A_WORD.has(name)
}

export type NameReader = (text: string) => Array<Piece>

/** Takes a sentence apart. Each thing is found once in it, the first time. */
export function nameReader(things: ReadonlyArray<Thing>): NameReader {
  const bySymbol = new Map<string, Thing>()
  const byName = new Map<string, Thing>()
  for (const thing of things) {
    if (!bySymbol.has(thing.symbol)) bySymbol.set(thing.symbol, thing)
    if (thing.together) continue
    for (const name of [
      thing.name,
      thing.is === 'stock' ? companyName(thing.symbol) : null,
    ])
      if (name && name !== thing.symbol && !byName.has(name))
        byName.set(name, thing)
  }
  if (bySymbol.size === 0) return (text) => [text]

  const alone = things.filter(
    ({ symbol, together }) =>
      !together && symbol.length > 2 && !ALSO_WORDS.has(symbol),
  )
  const all = anyOf(bySymbol.keys())
  const names = [...byName.keys()]
  const find = new RegExp(
    [
      `[(（]\\s*(?:\\p{Lu}[\\p{L} ]{1,9}:\\s*)?\\$?(?<inside>${all})\\s*[)）]`,
      // Half of a pair is not the coin: BTC-USDT opens on its own.
      `(?<![${LETTER}$])(?<!\\p{Lu}[-/])(?:\\$(?<money>${all})|(?<symbol>${anyOf(alone.map(({ symbol }) => symbol))}))(?![${LETTER}])(?![-/]\\p{Lu})`,
      `(?<![${LETTER}])(?<name>${anyOf(names.filter(spaced))})(?![${LETTER}])`,
      `(?<word>${anyOf(names.filter((name) => !spaced(name)))})`,
    ].join('|'),
    'gu',
  )

  return (text) => {
    const pieces: Array<Piece> = []
    const seen = new Set<Thing>()
    let last = 0
    /** A name whose symbol may stand right behind it. */
    let open: { from: number; to: number; thing: Thing } | null = null
    const put = (from: number, to: number, mention: Omit<Mention, 'text'>) => {
      if (from > last) pieces.push(text.slice(last, from))
      pieces.push({ ...mention, text: text.slice(from, to) })
      seen.add(mention.thing)
      last = to
    }
    const close = () => {
      if (open)
        put(open.from, open.to, {
          thing: open.thing,
          name: text.slice(open.from, open.to),
        })
      open = null
    }
    for (const match of text.matchAll(find)) {
      const { inside, money, symbol, name, word } = match.groups ?? {}
      const { index: from } = match
      const to = from + match[0].length
      const thing =
        bySymbol.get(inside ?? money ?? symbol) ?? byName.get(name ?? word)
      if (!thing) continue
      if (inside) {
        const named: typeof open = open
        if (named?.thing === thing && !text.slice(named.to, from).trim()) {
          open = null
          put(named.from, to, {
            thing,
            name: text.slice(named.from, named.to),
            symbol: inside,
          })
          continue
        }
        close()
        if (seen.has(thing)) continue
        const start = nameBefore(text, last, from, thing)
        const at = text.indexOf(inside, from)
        if (start !== null)
          put(start, to, {
            thing,
            name: text.slice(start, from).trim(),
            symbol: inside,
          })
        // Behind another word for it: "the cruise line (CCL)".
        else if (!thing.together)
          put(at, at + inside.length, { thing, symbol: inside })
        continue
      }
      close()
      if (seen.has(thing)) continue
      if (money ?? symbol) put(from, to, { thing, symbol: money ?? symbol })
      else if (standsAlone(text, from, match[0])) open = { from, to, thing }
    }
    close()
    if (last < text.length || pieces.length === 0) pieces.push(text.slice(last))
    return pieces
  }
}

/** The ones it names in so many words, in the order they are known by. */
export function thingsSaid(report: Said, read: NameReader): Set<Thing> {
  const said = new Set<Thing>()
  lookThrough(
    saidIn(report),
    (text) => {
      for (const piece of read(text))
        if (typeof piece !== 'string') said.add(piece.thing)
    },
    () => undefined,
  )
  return said
}

/** A few words that belong together, and which word of the text they start at. */
export type Bit = { at: number; pieces: Array<Piece> }

/**
 * The words of a text, for whoever shows them one after the other. A name of
 * three words is one bit, and the words behind it keep the number they had
 * before anybody knew that it is a name.
 */
export function bitsOf(
  words: ReadonlyArray<string>,
  pieces: ReadonlyArray<Piece>,
): Array<Bit> {
  const bits: Array<Bit> = []
  let piece = 0
  /** How much of the piece in hand has been given out. */
  let used = 0
  for (let at = 0; at < words.length; at++) {
    const bit: Bit = { at, pieces: [] }
    let left = words[at].length
    while (left > 0 && piece < pieces.length) {
      const now = pieces[piece]
      const text = typeof now === 'string' ? now : now.text
      const take = typeof now === 'string' ? now.slice(used, used + left) : now
      const long = typeof take === 'string' ? take.length : text.length
      bit.pieces.push(take)
      // A name takes the rest of its words along.
      for (left -= long; left < 0;) left += words[++at]?.length ?? -left
      used += long
      if (used >= text.length) {
        piece += 1
        used = 0
      }
    }
    bits.push(bit)
  }
  return bits
}
