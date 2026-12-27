// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A document of the account that fits in one row at the App Server: things by
 * name, each with the time it was changed.
 */
import { nothing } from './account-copy'
import type { AccountCopy, AccountDocument, AccountFetch } from './account-copy'

const PATH = '/api/user/workspace/'
const VERSION = 1

type Entry = { value: unknown; at: number }

export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** One row of the account, or null when it has none by that name. */
export async function readRow(
  fetch: AccountFetch,
  id: string,
): Promise<{ panels: unknown; updatedAt: number } | null> {
  const response = await fetch(`${PATH}${id}`, { method: 'GET' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const row = (await response.json()) as {
    panels?: unknown
    updatedAt?: number
  }
  return { panels: row.panels, updatedAt: row.updatedAt ?? 0 }
}

export async function writeRow(
  fetch: AccountFetch,
  id: string,
  panels: Record<string, unknown>,
): Promise<void> {
  const response = await fetch(`${PATH}${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name: id, panels }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}

function asDocument(
  entries: Record<string, unknown>,
  isReadable: (name: string, value: unknown) => boolean,
): AccountDocument {
  const document = nothing()
  for (const [name, entry] of Object.entries(entries)) {
    const { value, at } = (isObject(entry) ? entry : {}) as Partial<Entry>
    if (isReadable(name, value)) {
      document.items[name] = value
      document.at[name] = typeof at === 'number' ? at : 0
    } else {
      document.foreign[name] = entry
    }
  }
  return document
}

/** `isReadable` is what an entry has to be before a device takes it over. */
export function documentRow(
  id: string,
  isReadable: (name: string, value: unknown) => boolean,
): Pick<AccountCopy, 'load' | 'save'> {
  return {
    load: async (fetch) => {
      const row = await readRow(fetch, id)
      if (row === null) return null
      const { version, items } = (isObject(row.panels) ? row.panels : {}) as {
        version?: unknown
        items?: unknown
      }
      if (version !== VERSION || !isObject(items)) {
        throw new Error(`${id} document, version ${String(version)}`)
      }
      return asDocument(items, isReadable)
    },
    save: (fetch, { items, at, foreign }) => {
      const entries: Record<string, unknown> = { ...foreign }
      for (const [name, value] of Object.entries(items)) {
        entries[name] = { value, at: at[name] ?? 0 } satisfies Entry
      }
      return writeRow(fetch, id, { version: VERSION, items: entries })
    },
  }
}
