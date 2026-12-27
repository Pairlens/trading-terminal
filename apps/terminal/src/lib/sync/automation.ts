// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The workflows and the alerts of an account, one entry for each workflow,
 * each alert and each pair an alert watches.
 *
 * The App Server keeps them in two sets of its own and replaces a set whole.
 * 0.12 and older send theirs without looking at what is there, so a workflow
 * that is gone from the set may only be one they never heard of. That is why
 * what was deleted on purpose is written down in a row beside them.
 */
import { nothing } from './account-copy'
import { isObject, readRow, writeRow } from './document-row'
import { emitHydrateEverywhere } from './sync-channel'
import type { AccountCopy, AccountDocument, AccountFetch } from './account-copy'
import type { Items } from './two-sides'
import { printOf } from '@/lib/value-print'

type Thing = Record<string, unknown> & { id: string }

type List = {
  /** Its key in storage. */
  key: string
  /** What its things are called in the document. */
  prefix: string
  /** The server's own check: what fails it is not kept there. */
  isReadable: (thing: Thing) => boolean
}

const isFlow = ({ name, steps, edges }: Thing): boolean =>
  typeof name === 'string' && Array.isArray(steps) && Array.isArray(edges)

const WORKFLOWS: List = {
  key: 'workflows',
  prefix: 'workflow:',
  isReadable: isFlow,
}
const RULES: List = {
  key: 'notification-rules',
  prefix: 'rule:',
  isReadable: isFlow,
}
/** The pairs an alert watches. */
const BINDINGS: List = {
  key: 'notification-bindings',
  prefix: 'binding:',
  isReadable: ({ ruleId, pair, market }) =>
    [ruleId, pair, market].every((field) => typeof field === 'string'),
}
const LISTS = [WORKFLOWS, RULES, BINDINGS]

const SETS: ReadonlyArray<{ path: string; fields: Record<string, List> }> = [
  { path: '/api/workflows/bulk', fields: { workflows: WORKFLOWS } },
  {
    path: '/api/notifications/sync',
    fields: { rules: RULES, bindings: BINDINGS },
  },
]

const DELETED_ROW = 'automation-deleted'
const DELETED_VERSION = 1

const isThing = (value: unknown): value is Thing =>
  isObject(value) && typeof value.id === 'string'

const nameOf = (list: List, thing: unknown): string | null =>
  isThing(thing) ? `${list.prefix}${thing.id}` : null

function readList({ key }: List): Array<unknown> {
  try {
    const list: unknown = JSON.parse(
      localStorage.getItem(`pairlens:${key}`) ?? '[]',
    )
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** The list with the changes in, each thing where it was. */
function changed(list: List, changes: Items): Array<unknown> {
  const left = new Map(
    Object.entries(changes).filter(([name]) => name.startsWith(list.prefix)),
  )
  const next = readList(list).flatMap((thing) => {
    const name = nameOf(list, thing)
    if (name === null || !left.has(name)) return [thing]
    const change = left.get(name)
    left.delete(name)
    return change === undefined ? [] : [change]
  })
  return [...next, ...[...left.values()].filter((thing) => thing !== undefined)]
}

function ofSet(
  { items, foreign }: AccountDocument,
  fields: Record<string, List>,
): Record<string, Array<unknown>> {
  const all = Object.entries({ ...foreign, ...items })
  return Object.fromEntries(
    Object.entries(fields).map(([field, { prefix }]) => [
      field,
      all.filter(([name]) => name.startsWith(prefix)).map(([, thing]) => thing),
    ]),
  )
}

async function readDeleted(
  fetch: AccountFetch,
): Promise<Record<string, number>> {
  const row = await readRow(fetch, DELETED_ROW)
  if (row === null) return {}
  const { version, items } = (isObject(row.panels) ? row.panels : {}) as {
    version?: unknown
    items?: unknown
  }
  if (version !== DELETED_VERSION || !isObject(items)) {
    throw new Error(`${DELETED_ROW}, version ${String(version)}`)
  }
  return items as Record<string, number>
}

async function readSet(
  fetch: AccountFetch,
  path: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(path, { method: 'GET' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return (await response.json()) as Record<string, unknown>
}

export const automationCopy: AccountCopy = {
  name: 'automation',
  domain: 'automation',
  owns: (key) => LISTS.some((list) => list.key === key),

  readHere: () => {
    const items: Items = {}
    for (const list of LISTS) {
      for (const thing of readList(list)) {
        const name = nameOf(list, thing)
        if (name !== null && list.isReadable(thing as Thing))
          items[name] = thing
      }
    }
    return items
  },

  writeHere: (changes) => {
    const rules = changed(RULES, changes)
    const ids = new Set(rules.filter(isThing).map(({ id }) => id))
    const next: Array<[string, Array<unknown>]> = [
      [WORKFLOWS.key, changed(WORKFLOWS, changes)],
      [RULES.key, rules],
      [
        BINDINGS.key,
        // Given one more pair here while the alert was deleted there.
        changed(BINDINGS, changes).filter(
          (binding) => isObject(binding) && ids.has(String(binding.ruleId)),
        ),
      ],
    ]
    const before = next.map(
      ([key]) => [key, localStorage.getItem(`pairlens:${key}`)] as const,
    )
    try {
      for (const [key, things] of next) {
        localStorage.setItem(`pairlens:${key}`, JSON.stringify(things))
      }
    } catch {
      for (const [key, raw] of before) {
        if (raw === null) localStorage.removeItem(`pairlens:${key}`)
        else localStorage.setItem(`pairlens:${key}`, raw)
      }
      return false
    }
    for (const [key, things] of next) emitHydrateEverywhere(key, things)
    return true
  },

  load: async (fetch) => {
    const [deleted, ...answers] = await Promise.all([
      readDeleted(fetch),
      ...SETS.map(({ path }) => readSet(fetch, path)),
    ])
    const document: AccountDocument = { ...nothing(), deleted }
    SETS.forEach(({ path, fields }, index) => {
      for (const [field, list] of Object.entries(fields)) {
        const things = answers[index][field]
        if (!Array.isArray(things)) throw new Error(`${path}: no ${field}`)
        for (const thing of things) {
          const name = nameOf(list, thing)
          if (name === null) continue
          // An older version still had it and sent it again. One that was
          // worked on there since then counts.
          const { updatedAt } = thing as { updatedAt?: number }
          if (name in deleted && (updatedAt ?? 0) <= deleted[name]) continue
          const side = list.isReadable(thing) ? 'items' : 'foreign'
          document[side][name] = thing
        }
      }
    })
    return document
  },

  save: async (fetch, document, before) => {
    const deleted = { ...before.deleted }
    const now = Date.now()
    for (const name of Object.keys(before.items)) deleted[name] = now
    for (const name of Object.keys(document.items)) delete deleted[name]
    // First, or the others would bring back what only the set is missing.
    if (printOf(deleted) !== printOf(before.deleted)) {
      const items = deleted
      await writeRow(fetch, DELETED_ROW, { version: DELETED_VERSION, items })
    }
    for (const { path, fields } of SETS) {
      const body = ofSet(document, fields)
      if (printOf(body) === printOf(ofSet(before, fields))) continue
      const response = await fetch(path, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
    }
  },

  decide: (_name, here, there) => {
    const [mine, theirs] = [here, there] as Array<{ updatedAt?: number }>
    return (theirs.updatedAt ?? 0) > (mine.updatedAt ?? 0) ? 'there' : 'here'
  },
}
