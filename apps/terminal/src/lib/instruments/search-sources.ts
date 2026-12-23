// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the pair search does with answers that come in one by one.
 *
 * Two rules, both about rows the reader is already looking at: an answer goes
 * below everyone who answered before it, and while a longer query is on its
 * way the rows that still fit it stay where they are.
 */
import type { Instrument } from '@pairlens/shared/instrument-types'

/**
 * The order the sources are listed in.
 *
 * First come, first listed, and a place once taken is kept: a source already
 * showing rows for the query before this one does not trade places with
 * another because it was slower this time. Sources with nothing to show go
 * last, in the order they were asked.
 */
export function listedInOrder(
  before: ReadonlyArray<string>,
  sources: ReadonlyArray<{ id: string; arrivedAt: number; rows: number }>,
): Array<string> {
  const showing = sources.filter((source) => source.rows > 0)
  const kept = before.filter((id) => showing.some((s) => s.id === id))
  const arrived = showing
    .filter((source) => !kept.includes(source.id))
    .sort((a, b) =>
      a.arrivedAt === b.arrivedAt ? 0 : a.arrivedAt - b.arrivedAt,
    )
    .map((source) => source.id)
  const empty = sources.filter((source) => source.rows === 0)
  return [...kept, ...arrived, ...empty.map((source) => source.id)]
}

/** The rows found for a shorter query that the longer one would find too. */
export function stillMatching(
  items: Array<Instrument>,
  query: string,
): Array<Instrument> {
  const words = query
    .toLowerCase()
    .split(/[\s/-]+/)
    .filter(Boolean)
  if (words.length === 0) return []
  return items.filter((item) => {
    const address = 'address' in item ? String(item.address) : ''
    const text = `${item.symbol} ${item.name} ${address}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
}
