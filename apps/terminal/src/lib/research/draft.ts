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

export const BLOCKS = {
  chart: z.object({
    kind: z.literal('chart'),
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
    symbols: listOf(text(16), 14),
    notes: listOf(z.object({ title: text(70), text: maybeText(220) }), 2),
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
    title: text(70),
    worth: listOf(z.object({ name: text(90), cents: number }), 12),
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

const document = z.object({
  headline: text(90),
  summary: maybeText(700),
  good: z
    .object({
      until: day.optional().catch(undefined),
      why: maybeText(90),
      above: maybeNumber,
      below: maybeNumber,
    })
    .catch({ until: undefined, why: '', above: undefined, below: undefined }),
  blocks: listOf(block, 10),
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

/** One block by itself, for an answer that has one between its words. */
export async function readBlock(written: string): Promise<DraftBlock | null> {
  const { value } = await parsePartialJson(jsonIn(written))
  const read = block.safeParse(value)
  return read.success ? read.data : null
}
