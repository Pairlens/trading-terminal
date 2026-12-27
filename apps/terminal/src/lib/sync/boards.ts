// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The boards of an account: the arrangement of every pair page and Discovery
 * section, and the workspaces somebody made with their folders, layouts and
 * variables. One document at the App Server, one entry per thing.
 *
 * A board nobody arranged is not in it. Every device writes its default to
 * storage the first time it draws it, so having one says nothing.
 */
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'

import { emitHydrateEverywhere } from './sync-channel'
import type { AccountCopy, AccountDocument, AccountFetch } from './account-copy'
import type { Items, Seen } from './two-sides'
import type { SavedWorkspaces } from '@/lib/layout/saved-workspaces'
import type {
  CustomWorkspaceDefinition,
  TerminalLayout,
} from '@/lib/layout/types'
import { arrangementOf } from '@/lib/layout/arrangement'
import { isRetiredDefault, isSameBoard } from '@/lib/layout/retired-defaults'
import {
  asSavedWorkspaces,
  readSavedWorkspaces,
} from '@/lib/layout/saved-workspaces'
import { isValidLayout } from '@/lib/layout/utils'
import { discoveryWorkspaceFor } from '@/lib/layout/workspaces/discovery-workspace'
import { pairWorkspaceFor } from '@/lib/layout/workspaces/pair-workspace'
import { printOf } from '@/lib/value-print'

const PREFIX = 'pairlens:'
const PATH = '/api/user/workspace/'
/** Apart from the entry per board that 0.12 and older write and never read. */
const DOCUMENT = 'boards'
const VERSION = 1

// ── Names ────────────────────────────────────────────────────────────
//
// A board and a set of variables are called what they are called in storage,
// without the prefix. A workspace and a folder are entries of one list there,
// and get a name of their own here.

const ROUTE_BOARD = /^(terminal|discovery)\.layout(\.[a-z]+)?$/
const WORKSPACE_BOARD = /^workspace\.([\w-]+)\.layout$/
const VARIABLES = /^workspace-vars:([\w-]+)$/
const WORKSPACE = /^workspace:([\w-]+)$/
const FOLDER = /^workspace-folder:([\w-]+)$/

export function isBoard(name: string): boolean {
  return ROUTE_BOARD.test(name) || WORKSPACE_BOARD.test(name)
}

/** Whether a write under this key changes something in the document. */
export function isBoardKey(key: string): boolean {
  return key === 'custom-workspaces' || isBoard(key) || VARIABLES.test(key)
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** What an entry has to be before this device takes it over. */
function isReadable(name: string, value: unknown): boolean {
  if (isBoard(name)) return isValidLayout(value)
  if (VARIABLES.test(name)) return isObject(value)
  const id = (WORKSPACE.exec(name) ?? FOLDER.exec(name))?.[1]
  if (!id || !isObject(value)) return false
  if (value.id !== id || typeof value.name !== 'string') return false
  return (
    FOLDER.test(name) ||
    (Array.isArray(value.variables) && isValidLayout(value.defaultLayout))
  )
}

// ── This device ──────────────────────────────────────────────────────

const ROUTE_WORKSPACES = [pairWorkspaceFor, discoveryWorkspaceFor].flatMap(
  (workspaceFor) => INSTRUMENT_CLASSES.map((cls) => workspaceFor(cls)),
)

/** The boards somebody gets without arranging one. */
function defaultsOf(
  name: string,
  workspaces: ReadonlyArray<CustomWorkspaceDefinition>,
): Array<TerminalLayout> {
  const id = WORKSPACE_BOARD.exec(name)?.[1]
  if (id) {
    return workspaces
      .filter((workspace) => workspace.id === id)
      .map((workspace) => workspace.defaultLayout)
  }
  return ROUTE_WORKSPACES.filter(
    ({ storageKey }) => storageKey === `${PREFIX}${name}`,
  ).flatMap(({ defaultPreset, widePreset }) =>
    widePreset ? [defaultPreset, widePreset] : [defaultPreset],
  )
}

function isArranged(
  name: string,
  layout: TerminalLayout,
  workspaces: ReadonlyArray<CustomWorkspaceDefinition>,
): boolean {
  return (
    !isRetiredDefault(`${PREFIX}${name}`, layout) &&
    !defaultsOf(name, workspaces).some((other) => isSameBoard(layout, other))
  )
}

function parse(raw: string | null): unknown {
  try {
    return raw === null ? undefined : (JSON.parse(raw) as unknown)
  } catch {
    return undefined
  }
}

function readHere(seen: Seen): Items {
  const items: Items = {}
  const { workspaces, folders } = readSavedWorkspaces()
  for (const workspace of workspaces) {
    items[`workspace:${workspace.id}`] = workspace
  }
  for (const folder of folders) items[`workspace-folder:${folder.id}`] = folder

  const names = new Set([
    ...ROUTE_WORKSPACES.map(({ storageKey }) =>
      storageKey.slice(PREFIX.length),
    ),
    // Only of workspaces that exist: a board can be saved once more just after
    // its workspace was deleted.
    ...workspaces.flatMap(({ id }) => [
      `workspace.${id}.layout`,
      `workspace-vars:${id}`,
    ]),
  ])
  for (const name of names) {
    const value = parse(localStorage.getItem(`${PREFIX}${name}`))
    if (value === undefined || !isReadable(name, value)) continue
    // A default is news only where the two sides had something else before.
    if (
      isBoard(name) &&
      !(name in seen) &&
      !isArranged(name, value as TerminalLayout, workspaces)
    )
      continue
    items[name] = value
  }
  return items
}

/** The saved workspaces with the changes in, or null when there are none. */
function changedWorkspaces(changes: Items): SavedWorkspaces | null {
  const saved = readSavedWorkspaces()
  const apply = <T extends { id: string }>(
    list: Array<T>,
    pattern: RegExp,
  ): Array<T> => {
    let next = list
    for (const [name, value] of Object.entries(changes)) {
      const id = pattern.exec(name)?.[1]
      if (!id) continue
      const there = next.some((entry) => entry.id === id)
      if (value === undefined) next = next.filter((entry) => entry.id !== id)
      else if (there)
        next = next.map((entry) => (entry.id === id ? (value as T) : entry))
      else next = [...next, value as T]
    }
    return next
  }
  const workspaces = apply(saved.workspaces, WORKSPACE)
  const folders = apply(saved.folders, FOLDER)
  if (workspaces === saved.workspaces && folders === saved.folders) return null

  // Put into a folder here while that folder was deleted there.
  const exists = new Set<string | null>(folders.map(({ id }) => id))
  return {
    workspaces: workspaces.map((workspace) =>
      workspace.folderId && !exists.has(workspace.folderId)
        ? { ...workspace, folderId: null }
        : workspace,
    ),
    folders: folders.map((folder) =>
      folder.parentId && !exists.has(folder.parentId)
        ? { ...folder, parentId: null }
        : folder,
    ),
  }
}

function writeHere(changes: Items): boolean {
  const writes = new Map<string, unknown>()
  const saved = changedWorkspaces(changes)
  if (saved) writes.set('custom-workspaces', saved)
  for (const [name, value] of Object.entries(changes)) {
    if (isBoard(name) || VARIABLES.test(name)) writes.set(name, value)
  }

  const before = new Map<string, string | null>()
  try {
    for (const [key, value] of writes) {
      const storageKey = `${PREFIX}${key}`
      before.set(storageKey, localStorage.getItem(storageKey))
      if (value === undefined) localStorage.removeItem(storageKey)
      else localStorage.setItem(storageKey, JSON.stringify(value))
    }
  } catch {
    for (const [storageKey, raw] of before) {
      if (raw === null) localStorage.removeItem(storageKey)
      else localStorage.setItem(storageKey, raw)
    }
    return false
  }
  for (const [key, value] of writes) {
    if (value !== undefined) emitHydrateEverywhere(key, value)
  }
  return true
}

// ── The account ──────────────────────────────────────────────────────

type Entry = { value: unknown; at: number }

function asDocument(entries: Record<string, unknown>): AccountDocument {
  const document: AccountDocument = { items: {}, at: {}, foreign: {} }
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

/** One row of the account, or null when it has none by that name. */
async function readRow(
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

async function load(fetch: AccountFetch): Promise<AccountDocument | null> {
  const row = await readRow(fetch, DOCUMENT)
  if (row === null) return null
  const { version, items } = (isObject(row.panels) ? row.panels : {}) as {
    version?: unknown
    items?: unknown
  }
  if (version !== VERSION || !isObject(items)) {
    throw new Error(`boards document, version ${String(version)}`)
  }
  return asDocument(items)
}

async function save(
  fetch: AccountFetch,
  { items, at, foreign }: AccountDocument,
): Promise<void> {
  const entries: Record<string, unknown> = { ...foreign }
  for (const [name, value] of Object.entries(items)) {
    entries[name] = { value, at: at[name] ?? 0 } satisfies Entry
  }
  const response = await fetch(`${PATH}${DOCUMENT}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: DOCUMENT,
      panels: { version: VERSION, items: entries },
    }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}

async function loadOld(fetch: AccountFetch): Promise<AccountDocument> {
  const document: AccountDocument = { items: {}, at: {}, foreign: {} }
  const list = await readRow(fetch, 'custom-workspaces')
  const { workspaces, folders } = asSavedWorkspaces(list?.panels) ?? {
    workspaces: [],
    folders: [],
  }
  const add = (name: string, value: unknown, at: number) => {
    if (!isReadable(name, value)) return
    // 0.12 sent every board it drew, so most of these are defaults.
    if (isBoard(name) && !isArranged(name, value as TerminalLayout, workspaces))
      return
    document.items[name] = value
    document.at[name] = at
  }
  for (const workspace of workspaces) {
    add(`workspace:${workspace.id}`, workspace, workspace.updatedAt)
  }
  for (const folder of folders) add(`workspace-folder:${folder.id}`, folder, 0)

  const rows: Array<[name: string, row: string]> = [
    ...ROUTE_WORKSPACES.map(({ storageKey }): [string, string] => {
      const name = storageKey.slice(PREFIX.length)
      return [name, name.replaceAll('.', '-')]
    }),
    ...workspaces.flatMap(({ id }): Array<[string, string]> => [
      [`workspace.${id}.layout`, `${id}-layout`],
      [`workspace-vars:${id}`, `vars-${id}`],
    ]),
  ]
  await Promise.all(
    rows.map(async ([name, id]) => {
      const row = await readRow(fetch, id)
      if (row) add(name, row.panels, row.updatedAt)
    }),
  )
  return document
}

export const boardsCopy: AccountCopy = {
  name: 'boards',
  readHere,
  writeHere,
  load,
  loadOld,
  save,
  // Which tab is in front is not a change.
  print: (name, value) =>
    printOf(isBoard(name) ? arrangementOf(value as TerminalLayout) : value),
  decide: (name, here, there, { moment, hereAt, thereAt }) => {
    if (WORKSPACE.test(name)) {
      const [mine, theirs] = [here, there] as Array<CustomWorkspaceDefinition>
      return mine.updatedAt > theirs.updatedAt ? 'here' : 'there'
    }
    if (FOLDER.test(name)) return 'here'
    // Going back to the default does not undo what was arranged elsewhere.
    if (isBoard(name)) {
      const { workspaces } = readSavedWorkspaces()
      if (!isArranged(name, here as TerminalLayout, workspaces)) return 'there'
    }
    if (moment === 'new-device') return 'there'
    // Two devices that each had a board of their own all along. Neither of
    // them loses it on the day they update: the next change decides.
    if (moment === 'known-device') return 'apart'
    return hereAt > thereAt ? 'here' : 'there'
  },
}
