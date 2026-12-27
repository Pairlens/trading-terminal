// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an account has put on its charts: the drawings and the indicators, per
 * chart. One row at the App Server for all of them.
 */
import { emitHydrateEverywhere } from './sync-channel'
import type { AccountCopy, AccountDocument, AccountFetch } from './account-copy'
import type { Items } from './two-sides'

const PATH = '/api/user/chart-state'
/** Apart from the `_all` that 0.12 and older write over without reading it. */
const ROW = '_all.v2'
const OLD_ROW = '_all'
const VERSION = 1

const KINDS = ['drawings', 'indicators'] as const
type Kind = (typeof KINDS)[number]
type PerChart = Record<string, Array<unknown>>

const storageKeyOf = (kind: Kind): string => `pairlens:terminal.${kind}`

export function isChartMarksKey(key: string): boolean {
  return KINDS.some((kind) => key === `terminal.${kind}`)
}

function asPerChart(value: unknown): PerChart {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  // An empty list is a chart with nothing on it, which is no entry at all.
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, Array<unknown>] =>
        Array.isArray(entry[1]) && entry[1].length > 0,
    ),
  )
}

function readKind(kind: Kind): PerChart {
  try {
    return asPerChart(
      JSON.parse(localStorage.getItem(storageKeyOf(kind)) ?? '{}'),
    )
  } catch {
    return {}
  }
}

function asItems(state: Record<Kind, PerChart>): Items {
  const items: Items = {}
  for (const kind of KINDS) {
    for (const [chart, marks] of Object.entries(state[kind])) {
      items[`${kind}:${chart}`] = marks
    }
  }
  return items
}

function ofKind(items: Items, kind: Kind): Items {
  return Object.fromEntries(
    Object.entries(items)
      .filter(([name]) => name.startsWith(`${kind}:`))
      .map(([name, marks]) => [name.slice(kind.length + 1), marks]),
  )
}

function writeHere(changes: Items): boolean {
  const next = new Map<Kind, PerChart>()
  for (const kind of KINDS) {
    const changed = ofKind(changes, kind)
    if (Object.keys(changed).length === 0) continue
    next.set(kind, asPerChart({ ...readKind(kind), ...changed }))
  }
  const before = [...next.keys()].map(
    (kind) => [kind, localStorage.getItem(storageKeyOf(kind))] as const,
  )
  try {
    for (const [kind, marks] of next) {
      localStorage.setItem(storageKeyOf(kind), JSON.stringify(marks))
    }
  } catch {
    for (const [kind, raw] of before) {
      if (raw !== null) localStorage.setItem(storageKeyOf(kind), raw)
      else localStorage.removeItem(storageKeyOf(kind))
    }
    return false
  }
  for (const [kind, marks] of next)
    emitHydrateEverywhere(`terminal.${kind}`, marks)
  return true
}

type Row = { drawings?: unknown; indicators?: unknown; settings?: unknown }

async function readRow(fetch: AccountFetch, row: string): Promise<Row> {
  const response = await fetch(`${PATH}?pairKey=${row}`, { method: 'GET' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return (await response.json()) as Row
}

function asDocument(row: Row): AccountDocument {
  return {
    items: asItems({
      drawings: asPerChart(row.drawings),
      indicators: asPerChart(row.indicators),
    }),
    at: {},
    foreign: {},
  }
}

async function load(fetch: AccountFetch): Promise<AccountDocument | null> {
  const row = await readRow(fetch, ROW)
  const { version } = (row.settings ?? {}) as { version?: unknown }
  // The server answers an empty chart where it has no row, so the version is
  // what says that somebody wrote it. Without that check, an account that lost
  // its data would clear every device.
  if (version === undefined) return null
  if (version !== VERSION) {
    throw new Error(`chart marks, version ${String(version)}`)
  }
  return asDocument(row)
}

async function save(
  fetch: AccountFetch,
  { items }: AccountDocument,
): Promise<void> {
  const response = await fetch(PATH, {
    method: 'PUT',
    body: JSON.stringify({
      pairKey: ROW,
      drawings: ofKind(items, 'drawings'),
      indicators: ofKind(items, 'indicators'),
      settings: { version: VERSION },
    }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}

/** The drawings of both sides. One that is on both is taken from here. */
function bothDrawings(
  here: Array<{ id?: unknown }>,
  there: Array<{ id?: unknown }>,
): Array<unknown> {
  const mine = new Set(here.map(({ id }) => id))
  return [...there.filter(({ id }) => !mine.has(id)), ...here]
}

export const chartMarksCopy: AccountCopy = {
  name: 'charts',
  readHere: () =>
    asItems({
      drawings: readKind('drawings'),
      indicators: readKind('indicators'),
    }),
  writeHere,
  load,
  loadOld: async (fetch) => asDocument(await readRow(fetch, OLD_ROW)),
  save,
  decide: (name, here, there, { moment }) => {
    // A line somebody drew is never taken off to make room for another one.
    if (name.startsWith('drawings:')) {
      return {
        both: bothDrawings(
          here as Array<{ id?: unknown }>,
          there as Array<{ id?: unknown }>,
        ),
      }
    }
    return moment === 'new-device' ? 'there' : 'here'
  },
}
