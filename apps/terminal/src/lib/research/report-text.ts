// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report as text, for a model that is asked about it.
 *
 * Whoever answers a question about a report has to know what is in it, and
 * the drawings are data already. So this writes down what each block shows,
 * and keeps to a length that leaves room for the conversation.
 */
import type { Cited, FollowUp, ReportBlock, ResearchReport } from './report'

const MOST_CHARACTERS = 14_000

const day = (at: number) => new Date(at).toISOString().slice(0, 10)

const from = (cited: ReadonlyArray<Cited>): string => {
  const pages = cited
    .map((source) => source.from)
    .filter((source) => source.startsWith('http'))
  return pages.length > 0 ? ` (${[...new Set(pages)].join(' , ')})` : ''
}

const figure = (value: number) =>
  Intl.NumberFormat('en', { maximumSignificantDigits: 6 }).format(value)

/** One block, in lines. */
export function linesOf(block: ReportBlock): Array<string> {
  switch (block.kind) {
    case 'chart':
      return [
        `## The chart, in candles of ${block.frame}`,
        `The answer holds while the price is between ${figure(block.bottom)} and ${figure(block.top)}.`,
        `Above: ${block.above}`,
        `Below: ${block.below}`,
      ]
    case 'bars':
      return [
        `## ${block.title}${from(block.cited)}`,
        block.values
          .map(
            ({ label, value, expected }) =>
              `${label}: ${figure(value)}${block.unit}${expected ? ' (expected)' : ''}`,
          )
          .join(', '),
      ]
    case 'split':
      return [
        `## ${block.title}${from(block.cited)}`,
        block.note,
        ...block.parts.map(
          ({ name, note, value }) =>
            `- ${name}: ${figure(value)}${block.unit}. ${note}`,
        ),
      ]
    case 'line':
      return [
        `## ${block.title}`,
        ...block.events.map(
          ({ at, price, title, text }) =>
            `- ${day(at)}, at ${figure(price)}: ${title}. ${text}`,
        ),
      ]
    case 'claims':
      return block.sides.flatMap(({ title, claims }) => [
        `## ${title}`,
        ...claims.map(
          (claim) => `- ${claim.title}. ${claim.text}${from(claim.cited)}`,
        ),
      ])
    case 'flow':
      return [
        `## ${block.title}${from(block.cited)}`,
        block.note,
        ...block.payers.map(({ name, note }) => `- Pays it: ${name}. ${note}`),
        ...block.suppliers.map(
          ({ name, note }) => `- It pays: ${name}. ${note}`,
        ),
      ]
    case 'moves':
      return [
        `## ${block.title}, since ${day(block.since)}`,
        block.rows
          .map(({ name, percent }) => `${name} ${percent.toFixed(1)}%`)
          .join(', '),
        ...block.notes.map(({ title, text }) => `- ${title}. ${text}`),
      ]
    case 'rank':
      return [
        `## ${block.title}`,
        block.rows
          .map(
            ({ name, value, before }) =>
              `${name} ${figure(value)}${before === undefined ? '' : ` (before: ${figure(before)})`}`,
          )
          .join(', '),
      ]
    case 'story':
      return [
        `## ${block.title}${from(block.cited)}`,
        ...block.points.map(
          ({ at, price, label, note }) =>
            `- ${day(at)}: ${figure(price)} ${block.unit}. ${label}. ${note}`,
        ),
      ]
    case 'timeline':
      return [
        `## ${block.title}`,
        ...block.rows.map(
          ({ when, title, text, value, cited }) =>
            `- ${when}: ${title}. ${text}${value ? ` ${value}.` : ''}${from(cited)}`,
        ),
      ]
    case 'finds':
      return [
        `## ${block.title}`,
        ...block.found
          .slice(0, 20)
          .map(
            ({ symbol, name, chain, address, poolUsd, tradesDay }) =>
              `- ${symbol} (${name}) on ${chain}, ${address}: $${figure(poolUsd)} in the pool, ${tradesDay} trades a day`,
          ),
        ...block.picks.map(({ address, text }) => `- ${address}: ${text}`),
      ]
    case 'facts':
      return block.facts.map(
        ({ label, value, text, cited = [] }) =>
          `- ${label}: ${value}. ${text}${from(cited)}`,
      )
    case 'text':
      return [`## ${block.title}${from(block.cited)}`, block.text]
    case 'table':
      return [
        `## ${block.title}${from(block.cited)}`,
        ['', ...block.columns].join(' | '),
        ...block.rows.map(({ name, cells }) => [name, ...cells].join(' | ')),
      ]
    case 'odds':
      return [
        `## ${block.title}`,
        ...block.rows.map(
          ({ name, price, worth }) =>
            `- ${name}: ${figure(price * 100)}%${worth === undefined ? '' : `, worth ${figure(worth * 100)}% by the evidence`}`,
        ),
      ]
  }
}

/** An answer to a question about a report, as it was written. */
export function answerText({ pieces }: Pick<FollowUp, 'pieces'>): string {
  return pieces
    .flatMap((piece) =>
      piece.kind === 'words' ? [piece.text] : linesOf(piece),
    )
    .filter(Boolean)
    .join('\n\n')
}

/** Cut to a length, for whoever has to read other things as well. */
const upTo = (text: string, most: number) =>
  text.length > most
    ? `${text.slice(0, most)}\n(The rest is on the report's own page.)`
    : text

export function reportText(
  report: ResearchReport,
  { most = MOST_CHARACTERS }: { most?: number } = {},
): string {
  const list = (title: string, lines: ReadonlyArray<string>) =>
    lines.length > 0 ? [title, ...lines.map((line) => `- ${line}`)] : []
  const text = [
    `# ${report.headline}`,
    report.summary,
    ...report.blocks.flatMap(linesOf),
    ...(report.plain ? [report.plain] : []),
    ...(report.careful ? [`Careful: ${report.careful}`] : []),
    ...list('## What it checks next time', report.checks),
    ...list(
      '## Dates to know',
      report.dates.map(({ at, text: what }) => `${day(at)}: ${what}`),
    ),
    ...list('## What it could not find', report.missing),
  ]
    .filter(Boolean)
    .join('\n')
  const asked = (report.asked ?? [])
    .filter(({ status }) => status === 'done')
    .map(
      (one) => `## Asked about it later: ${one.question}\n${answerText(one)}`,
    )
    .join('\n')
  // Each with room of its own: a long report must not push out the answers.
  return [upTo(text, most), asked && upTo(asked, most / 2)]
    .filter(Boolean)
    .join('\n')
}
