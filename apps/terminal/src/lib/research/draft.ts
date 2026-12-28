// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the writer sends back, before the terminal makes a report of it.
 *
 * It answers with one JSON document in plain text, because that is the one
 * thing every provider can do: some have no structured output, and the ones a
 * user runs at home often have it wrong. So this reads generously. A document
 * inside a code fence, one that was cut off, a price with a dollar sign in
 * front of it: all fine. A block that still makes no sense is left out, and
 * the rest of the report is not.
 */
import { parsePartialJson } from 'ai'
import { z } from 'zod'

// ── Reading what people and models write ─────────────────────────────

/** `$63,270.5`, `1.2B` and `94%` are numbers to everybody but JSON. */
function asNumber(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? undefined
  const found = /^[^\d-]*(-?[\d,]*\.?\d+)\s*([kmbt])?\b/i.exec(value.trim())
  if (!found) return undefined
  const size = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[
    (found[2] ?? '').toLowerCase()
  ]
  return Number(found[1].replaceAll(',', '')) * (size ?? 1)
}

/** Markdown has no place in a block: the terminal sets the type. */
function plain(value: string): string {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const number = z.preprocess(asNumber, z.number().finite())
const maybeNumber = number.optional().catch(undefined)

/** Cut at a word, with the end marked. */
function shorten(text: string, characters: number): string {
  if (text.length <= characters) return text
  const cut = text.slice(0, characters)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), characters / 2)).replace(/[\s,;:.]+$/, '')}…`
}

/** What a model wrote as one line of ours. */
export const asLine = (written: string, characters: number) =>
  shorten(plain(written), characters)

const text = (characters: number) =>
  z.preprocess(
    (value) => (typeof value === 'number' ? String(value) : value),
    z
      .string()
      .transform((value) => shorten(plain(value), characters))
      .pipe(z.string().min(1)),
  )
const maybeText = (characters: number) => text(characters).catch('')

/** Entries that do not parse are dropped, not the list they are in. */
const listOf = <T extends z.ZodType>(entry: T, most: number, least = 0) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((entries) =>
      entries
        .flatMap((value) => {
          const read = entry.safeParse(value)
          return read.success ? [read.data] : []
        })
        .slice(0, most),
    )
    .refine((entries) => entries.length >= least)

/** `2027-01-27`, or a month when that is all anybody knows. */
const day = z
  .string()
  .transform((value) => {
    const [, year, month, date] =
      /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(value.trim()) ?? []
    return year ? Date.UTC(+year, +month - 1, date ? +date : 1) : NaN
  })
  .refine(Number.isFinite)

// ── Where a claim comes from ─────────────────────────────────────────

const cited = z.preprocess(
  (value) => (typeof value === 'string' ? { from: value } : value),
  z.object({
    from: z.string().min(1),
    quote: text(400).optional().catch(undefined),
  }),
)
const sources = z.preprocess(
  (value) => (Array.isArray(value) ? value : value ? [value] : []),
  listOf(cited, 3),
)

// ── The blocks ───────────────────────────────────────────────────────

const labelled = z.object({ label: maybeText(14), value: number })

const figure = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('bars'), values: listOf(labelled, 5, 2) }),
    z.object({
      kind: z.literal('points'),
      values: listOf(number, 6, 2),
      line: maybeNumber,
    }),
    z.object({ kind: z.literal('step'), from: text(12), to: text(12) }),
    z.object({
      kind: z.literal('number'),
      value: text(10),
      label: maybeText(26),
    }),
  ])
  .optional()
  .catch(undefined)

const claim = z.object({
  title: text(110),
  text: maybeText(320),
  figure,
  sources,
})

const flowSide = listOf(
  z.object({
    name: text(28),
    symbol: maybeText(16),
    note: maybeText(64),
    weight: number
      .transform((value) => Math.min(3, Math.max(1, value)))
      .catch(1),
  }),
  7,
)

/** What trades: NVDA, BTC-USDT, or jupiter:address-USDC with its exchange. */
const traded = text(160)
/** Whose prices it shows. Only an answer may show another one's. */
const of = traded.optional().catch(undefined)

/** Two things worth saying under a drawing of the terminal's own. */
const notes = listOf(z.object({ title: text(70), text: maybeText(220) }), 2)

export const BLOCKS = {
  chart: z.object({
    kind: z.literal('chart'),
    of,
    top: number,
    bottom: number,
    labels: z.object({
      above: text(24),
      inside: maybeText(24),
      below: text(24),
    }),
    above: maybeText(140),
    below: maybeText(140),
    onDay: maybeText(140),
    join: z.enum(['lows', 'highs']).optional().catch(undefined),
  }),
  bars: z.object({
    kind: z.literal('bars'),
    title: text(70),
    unit: maybeText(40),
    values: listOf(
      labelled.extend({ expected: z.boolean().optional().catch(undefined) }),
      12,
      2,
    ),
    sources,
  }),
  split: z.object({
    kind: z.literal('split'),
    title: text(70),
    note: maybeText(60),
    unit: maybeText(40),
    parts: listOf(
      z.object({ name: text(40), note: maybeText(70), value: number }),
      6,
      2,
    ),
    sources,
  }),
  line: z.object({
    kind: z.literal('line'),
    of,
    title: text(70),
    events: listOf(z.object({ day, title: text(40), text: maybeText(80) }), 4),
  }),
  claims: z.object({
    kind: z.literal('claims'),
    sides: listOf(
      z.object({ title: text(50), claims: listOf(claim, 4, 1) }),
      2,
      1,
    ),
  }),
  flow: z.object({
    kind: z.literal('flow'),
    of,
    title: text(70),
    note: maybeText(300),
    centre: maybeText(60),
    payers: flowSide,
    suppliers: flowSide,
    sources,
  }),
  moves: z.object({
    kind: z.literal('moves'),
    title: text(70),
    since: day.optional().catch(undefined),
    symbols: listOf(traded, 14),
    notes,
  }),
  rank: z.object({ kind: z.literal('rank'), title: text(70) }),
  story: z.object({
    kind: z.literal('story'),
    title: text(70),
    unit: maybeText(8),
    points: listOf(
      z.object({
        day,
        price: number.pipe(z.number().positive()),
        label: maybeText(40),
        note: maybeText(50),
      }),
      10,
      3,
    ),
    sources,
  }),
  timeline: z.object({
    kind: z.literal('timeline'),
    title: text(70),
    rows: listOf(
      z.object({
        when: text(30),
        title: text(90),
        text: maybeText(240),
        value: maybeText(20),
        note: maybeText(30),
        sources,
      }),
      10,
      2,
    ),
  }),
  finds: z.object({
    kind: z.literal('finds'),
    title: text(70),
    picks: listOf(z.object({ id: text(120), text: text(180) }), 3),
  }),
  facts: z.object({
    kind: z.literal('facts'),
    facts: listOf(
      z.object({
        label: text(40),
        value: text(40),
        text: maybeText(160),
        sources,
      }),
      6,
    ),
  }),
  text: z.object({
    kind: z.literal('text'),
    title: text(70),
    text: text(900),
    sources,
  }),
  table: z.object({
    kind: z.literal('table'),
    title: text(70),
    columns: listOf(text(28), 6, 1),
    rows: listOf(
      z.object({ name: text(28), cells: listOf(maybeText(60), 6, 1) }),
      12,
      2,
    ),
    sources,
  }),
  odds: z.object({
    kind: z.literal('odds'),
    of,
    title: text(70),
    worth: listOf(z.object({ name: text(90), cents: number }), 12),
  }),
  versus: z.object({
    kind: z.literal('versus'),
    title: text(70),
    since: day.optional().catch(undefined),
    symbols: listOf(traded, 6),
    notes,
  }),
  months: z.object({ kind: z.literal('months'), of, title: text(70) }),
  falls: z.object({ kind: z.literal('falls'), of, title: text(70) }),
  matrix: z.object({
    kind: z.literal('matrix'),
    title: text(70),
    symbols: listOf(traded, 8),
  }),
  after: z.object({
    kind: z.literal('after'),
    of,
    title: text(70),
    days: listOf(z.object({ day, text: maybeText(70) }), 10, 2),
  }),
  swings: z.object({ kind: z.literal('swings'), of, title: text(70) }),
  profile: z.object({ kind: z.literal('profile'), of, title: text(70) }),
  series: z.object({
    kind: z.literal('series'),
    as: z.enum(['lines', 'stack']).catch('lines'),
    title: text(70),
    unit: maybeText(40),
    labels: listOf(text(14), 16, 2),
    expected: number
      .transform((value) => Math.max(0, Math.round(value)))
      .catch(0),
    // A value that is missing keeps its place: the next one is another month.
    series: listOf(
      z.object({
        name: text(28),
        values: z.array(number.nullable().catch(null)).max(24),
      }),
      5,
      1,
    ),
    sources,
  }),
  bridge: z.object({
    kind: z.literal('bridge'),
    title: text(70),
    unit: maybeText(40),
    start: z.object({ label: text(24), value: number }),
    steps: listOf(z.object({ label: text(24), value: number }), 8, 1),
    end: z.object({ label: text(24), value: maybeNumber }),
    sources,
  }),
  dots: z.object({
    kind: z.literal('dots'),
    title: text(70),
    across: text(60),
    up: text(60),
    points: listOf(
      z.object({ name: text(28), symbol: maybeText(16), x: number, y: number }),
      16,
      3,
    ),
    sources,
  }),
  ranges: z.object({
    kind: z.literal('ranges'),
    title: text(70),
    rows: listOf(
      z.object({
        name: text(40),
        unit: maybeText(24),
        low: number,
        middle: maybeNumber,
        high: number,
        before: maybeNumber,
        own: maybeNumber,
      }),
      8,
      1,
    ),
    sources,
  }),
  tiles: z.object({
    kind: z.literal('tiles'),
    title: text(70),
    unit: maybeText(40),
    parts: listOf(
      z.object({
        name: text(28),
        symbol: maybeText(16),
        value: number.pipe(z.number().positive()),
      }),
      24,
      4,
    ),
    sources,
  }),
  quotes: z.object({
    kind: z.literal('quotes'),
    title: text(70),
    said: listOf(
      z.object({
        who: text(48),
        role: maybeText(60),
        day: day.optional().catch(undefined),
        quote: text(400),
        from: z.string().min(1),
      }),
      6,
      1,
    ),
  }),
  cases: z.object({
    kind: z.literal('cases'),
    title: text(70),
    cases: listOf(
      z.object({
        title: text(40),
        text: maybeText(240),
        needs: listOf(text(110), 4),
        sign: maybeText(140),
      }),
      3,
      2,
    ),
  }),
} as const

export type DraftBlock = {
  [Kind in keyof typeof BLOCKS]: z.output<(typeof BLOCKS)[Kind]>
}[keyof typeof BLOCKS]
export type DraftOf<TKind extends keyof typeof BLOCKS> = z.output<
  (typeof BLOCKS)[TKind]
>

const block = z
  .object({ kind: z.string() })
  .loose()
  .transform((value, context): DraftBlock => {
    const schema = Object.hasOwn(BLOCKS, value.kind)
      ? BLOCKS[value.kind as keyof typeof BLOCKS]
      : null
    const read = schema?.safeParse(value)
    if (read?.success) return read.data
    context.addIssue({
      code: 'custom',
      message: `No such block: ${value.kind}`,
    })
    return z.NEVER
  })

// ── The document ─────────────────────────────────────────────────────

const HEADLINE = 90
const SUMMARY = 700
const MOST_BLOCKS = 10

/** Something it names that people trade. `is` is read in names.ts. */
const named = z.object({
  symbol: text(12),
  name: text(60),
  is: text(12).catch('stock'),
})
const MOST_NAMED = 30

const document = z.object({
  headline: text(HEADLINE),
  summary: maybeText(SUMMARY),
  named: listOf(named, MOST_NAMED),
  good: z
    .object({
      until: day.optional().catch(undefined),
      why: maybeText(90),
      above: maybeNumber,
      below: maybeNumber,
    })
    .catch({ until: undefined, why: '', above: undefined, below: undefined }),
  blocks: listOf(block, MOST_BLOCKS),
  checks: listOf(text(180), 4),
  dates: listOf(z.object({ day, text: text(180) }), 6),
  missing: listOf(text(240), 5),
  careful: maybeText(400),
  next: listOf(
    z.object({
      about: maybeText(80),
      question: maybeText(20),
      words: maybeText(160),
    }),
    5,
  ),
  compared: listOf(
    z.object({
      state: z.enum(['still', 'gone', 'new']),
      claim: text(160),
      text: maybeText(200),
    }),
    8,
  ),
})

export type ReportDraft = z.output<typeof document>

/** The JSON in an answer, with whatever was said around it left out. */
function jsonIn(answer: string): string {
  const start = answer.indexOf('{')
  if (start === -1) return ''
  const end = answer.lastIndexOf('}')
  const whole = answer.slice(start, end > start ? end + 1 : undefined)
  // Cut off in the middle, the last bracket closes something inside.
  return /```\s*$|\}\s*$/.test(answer.trim()) ? whole : answer.slice(start)
}

/** Null when there is no report in it. */
export async function readDraft(answer: string): Promise<ReportDraft | null> {
  const { value } = await parsePartialJson(jsonIn(answer))
  if (typeof value !== 'object' || value === null) return null
  const read = document.safeParse(value)
  // An answer without anything to look at is not a report either.
  return read.success && (read.data.blocks.length > 0 || read.data.summary)
    ? read.data
    : null
}

// ── While it is being written ────────────────────────────────────────

export type BlockKindName = keyof typeof BLOCKS

/** A sentence of a block, or what stands over some of them. */
export type DraftLine = { text: string; title: boolean }

/** The block it is on. */
export type Unfinished = {
  kind: BlockKindName
  title: string
  /** Its sentences as far as they got, of a block that is made of them. */
  lines: Array<DraftLine>
}

export type DraftSoFar = {
  headline: string
  summary: string
  named: ReportDraft['named']
  /** The ones that are whole. What makes no sense is not among them. */
  blocks: Array<DraftBlock>
  writing: Unfinished | null
}

/**
 * The kinds that keep every sentence they have. In the others a figure needs
 * its page first, and nobody should see one that is thrown out a moment later.
 */
const SENTENCES: ReadonlySet<string> = new Set<BlockKindName>([
  'text',
  'claims',
  'timeline',
  'cases',
])
/** Not for reading: what a block is, and where it is from. */
const NO_WORDS = new Set(['kind', 'sources', 'figure', 'day'])

function linesIn(value: unknown, title = false): Array<DraftLine> {
  if (typeof value === 'string') {
    const text = plain(value).replace(/\*+$/, '')
    return text ? [{ text, title }] : []
  }
  if (Array.isArray(value)) return value.flatMap((one) => linesIn(one))
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, inside]) =>
    NO_WORDS.has(key) ? [] : linesIn(inside, key === 'title'),
  )
}

function unfinished(value: unknown): Unfinished | null {
  if (typeof value !== 'object' || value === null) return null
  const { kind, title, ...rest } = value as Record<string, unknown>
  // `t` is on its way to being a table, or a text.
  if (typeof kind !== 'string' || !Object.hasOwn(BLOCKS, kind)) return null
  return {
    kind: kind as BlockKindName,
    title: typeof title === 'string' ? plain(title) : '',
    lines: SENTENCES.has(kind) ? linesIn(rest) : [],
  }
}

/** What a drawing in an answer is going to be, as soon as it says so. */
export function kindOfDrawing(json: string): BlockKindName | null {
  const kind = /"kind"\s*:\s*"(\w+)"/.exec(json)?.[1]
  return kind && Object.hasOwn(BLOCKS, kind) ? (kind as BlockKindName) : null
}

/** What there is of a document that is still being written. */
export async function readSoFar(answer: string): Promise<DraftSoFar | null> {
  const { value, state } = await parsePartialJson(jsonIn(answer))
  if (typeof value !== 'object' || value === null) return null
  const { headline, summary, blocks, ...rest } = value as Record<
    string,
    unknown
  >
  const listed = Array.isArray(blocks) ? blocks.slice(0, MOST_BLOCKS) : []
  // Whatever comes behind a list closes its last one.
  const writing = state === 'successful-parse' ? '' : Object.keys(value).at(-1)
  const open = writing === 'blocks'
  const names = Array.isArray(rest.named) ? rest.named : []
  const words = (one: unknown, characters: number) =>
    typeof one === 'string' ? asLine(one, characters) : ''
  return {
    headline: words(headline, HEADLINE),
    summary: words(summary, SUMMARY),
    named: listOf(named, MOST_NAMED).parse(
      writing === 'named' ? names.slice(0, -1) : names,
    ),
    blocks: (open ? listed.slice(0, -1) : listed).flatMap((one) => {
      const read = block.safeParse(one)
      return read.success ? [read.data] : []
    }),
    writing: open ? unfinished(listed.at(-1)) : null,
  }
}

/** One block by itself, for an answer that has one between its words. */
export async function readBlock(written: string): Promise<DraftBlock | null> {
  const { value } = await parsePartialJson(jsonIn(written))
  const read = block.safeParse(value)
  return read.success ? read.data : null
}
