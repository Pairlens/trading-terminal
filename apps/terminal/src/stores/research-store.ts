// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every report on this device, and the ones being written.
 *
 * Two tiers, like the conversations have: a small list with the question, the
 * answer and how long it holds, read at every start, and one key per report
 * for the report itself. A third key holds the pages of a report that is not
 * finished, so that it can go on after the terminal was closed or the AI ran
 * out. It goes when the report is done.
 *
 * Every change starts from what is in storage: the desktop app has several
 * windows, and a report finished in one must not be lost to another.
 */
import { create } from 'zustand'
import type { ResearchAsk } from '@/lib/research/ask'
import type {
  FollowUp,
  GoodUntil,
  OutOfDate,
  ReportAi,
  ResearchFailure,
  ResearchReport,
} from '@/lib/research/report'
import type { KeptMaterial } from '@/lib/research/run-research'
import { askKey } from '@/lib/research/ask'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'

const LIST = 'research.reports'
const LIST_KEY = `pairlens:${LIST}`
const REPORT_PREFIX = 'pairlens:research.report.'
const KEPT_PREFIX = 'pairlens:research.kept.'
/** Tells the other windows that a report got a question or an answer. */
const ASKED = 'research.asked'

/** The oldest one makes room. */
export const MAX_REPORTS = 60

export type ResearchStatus =
  /** Being written, or next in line for it. */
  | 'working'
  | 'done'
  /** It could not be finished. What it read is kept. */
  | 'failed'
  /** Nobody is there to write it: no AI is connected. */
  | 'waiting'

export type ResearchEntry = {
  id: string
  ask: ResearchAsk
  /** Two asks with the same key are the same one. See `askKey`. */
  key: string
  status: ResearchStatus
  /** Who asked: the page, the chat, or a report that looks again by itself. */
  origin: 'page' | 'chat' | 'again'
  /** The language it is written in, as a tag. */
  language: string
  askedAt: number
  finishedAt?: number
  /** Opened since it was finished. Until then the telescope has a dot. */
  readAt?: number
  /** How often it was started. A reload starts it again, but not for ever. */
  tries: number
  ai: ReportAi | null
  /** What they added while it was working. */
  added?: Array<string>
  failure?: ResearchFailure

  // ── Once it is done ──
  headline?: string
  summary?: string
  pages?: number
  price?: { value: number; unit: string } | null
  good?: GoodUntil
  /** Closed candles were looked at up to here. */
  checkedTo?: number
  out?: OutOfDate
  /** Somebody saw that it is out of date. */
  outSeen?: boolean
  /** Looks again by itself when it is out of date. Off until turned on. */
  again: boolean
  /** The look before this one, and the one after it. */
  previous?: string
  next?: string
  /** A question about it was answered, and nobody has read that yet. */
  answered?: { id: string; question: string; at: number }
}

type Saved = { version: 1; items: Array<ResearchEntry> }

// ── Storage ──────────────────────────────────────────────────────────

function isEntry(value: unknown): value is ResearchEntry {
  if (typeof value !== 'object' || value === null) return false
  const { id, ask, key, status, askedAt } = value as Partial<ResearchEntry>
  return (
    typeof id === 'string' &&
    typeof key === 'string' &&
    typeof status === 'string' &&
    typeof askedAt === 'number' &&
    typeof ask === 'object' &&
    typeof (ask as Partial<ResearchAsk> | null)?.about === 'object'
  )
}

/** What a list looks like after a round trip, with the unreadable left out. */
export function readEntries(value: unknown): Array<ResearchEntry> {
  const { items } = (value ?? {}) as Partial<Saved>
  return Array.isArray(items) ? items.filter(isEntry) : []
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function drop(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing points at it any more either way.
  }
}

const newest = (items: ReadonlyArray<ResearchEntry>) =>
  [...items].sort((a, b) => b.askedAt - a.askedAt)

/** Which ones go when there are too many: the oldest that is not at work. */
function overflow(items: ReadonlyArray<ResearchEntry>): Array<ResearchEntry> {
  const spare = items.length - MAX_REPORTS
  return spare > 0
    ? newest(items)
        .filter(({ status }) => status !== 'working')
        .slice(-spare)
    : []
}

/** Writes, and gives up the oldest reports when there is no room. */
function put(key: string, value: unknown, keep: string): boolean {
  const text = JSON.stringify(value)
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      localStorage.setItem(key, text)
      return true
    } catch {
      const oldest = useResearchStore
        .getState()
        .items.filter(({ id, status }) => id !== keep && status !== 'working')
        .at(-1)
      if (!oldest) return false
      useResearchStore.getState().remove(oldest.id)
    }
  }
  return false
}

// ── The store ────────────────────────────────────────────────────────

type ResearchStore = {
  /** Newest first. */
  items: Array<ResearchEntry>
  /** Reports that were opened, or written, in this window. */
  reports: Record<string, ResearchReport>
  /** Puts one in the list. */
  add: (entry: ResearchEntry) => void
  /** Changes one, when it is still there. */
  change: (
    id: string,
    step: (entry: ResearchEntry) => Partial<ResearchEntry> | null,
  ) => void
  remove: (id: string) => void
  /** The report itself, read the first time somebody wants it. */
  open: (id: string) => ResearchReport | null
  finish: (
    id: string,
    report: ResearchReport,
    entry: Partial<ResearchEntry>,
  ) => void
  /** Changes what was asked about a report, when it is still there. */
  follow: (
    id: string,
    step: (asked: Array<FollowUp>) => Array<FollowUp>,
  ) => void
}

let onlyHere = false

export const useResearchStore = create<ResearchStore>((set, get) => {
  const update = (
    step: (items: Array<ResearchEntry>) => Array<ResearchEntry>,
  ) => {
    const before = onlyHere ? get().items : readEntries(read(LIST_KEY))
    const items = newest(step(before))
    const gone = overflow(items)
    const kept = items.filter((item) => !gone.includes(item))
    for (const { id } of gone) {
      drop(REPORT_PREFIX + id)
      drop(KEPT_PREFIX + id)
    }
    const saved: Saved = { version: 1, items: kept }
    set({ items: kept })
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(saved))
      onlyHere = false
    } catch {
      onlyHere = true
    }
    emitWrite(LIST, saved)
  }

  const saved = (id: string): ResearchReport | null => {
    const report = read(REPORT_PREFIX + id) as ResearchReport | null
    return report && Array.isArray(report.blocks) ? report : null
  }

  return {
    items: newest(readEntries(read(LIST_KEY))),
    reports: {},

    add: (entry) =>
      update((items) => [
        entry,
        ...items.map((item) =>
          item.id === entry.previous ? { ...item, next: entry.id } : item,
        ),
      ]),

    change: (id, step) => {
      const entry = get().items.find((item) => item.id === id)
      const changed = entry && step(entry)
      if (!changed) return
      update((items) =>
        items.map((item) => (item.id === id ? { ...item, ...changed } : item)),
      )
    },

    remove: (id) => {
      const { [id]: _gone, ...reports } = get().reports
      set({ reports })
      drop(REPORT_PREFIX + id)
      drop(KEPT_PREFIX + id)
      const { previous, next } =
        get().items.find((item) => item.id === id) ?? {}
      update((items) =>
        items
          .filter((item) => item.id !== id)
          // The looks before and after it hold hands over the gap.
          .map((item) =>
            item.id === previous
              ? { ...item, next }
              : item.id === next
                ? { ...item, previous }
                : item,
          ),
      )
    },

    open: (id) => {
      const known = get().reports[id] as ResearchReport | undefined
      if (known) return known
      const report = saved(id)
      if (!report) return null
      set({ reports: { ...get().reports, [id]: report } })
      return report
    },

    finish: (id, report, entry) => {
      set({ reports: { ...get().reports, [id]: report } })
      put(REPORT_PREFIX + id, report, id)
      drop(KEPT_PREFIX + id)
      get().change(id, () => ({ ...entry, status: 'done', failure: undefined }))
    },

    follow: (id, step) => {
      // Not in the list any more: thrown away while the answer was written.
      if (!get().items.some((item) => item.id === id)) return
      const report = saved(id) ?? get().open(id)
      if (!report) return
      const changed = { ...report, asked: step(report.asked ?? []) }
      set({ reports: { ...get().reports, [id]: changed } })
      put(REPORT_PREFIX + id, changed, id)
      emitWrite(ASKED, { id })
    },
  }
})

// Another window wrote it, and it is in storage already.
onHydrate((key, value) => {
  if (key === LIST)
    useResearchStore.setState({ items: newest(readEntries(value)) })
  if (key === ASKED) {
    const { id } = (value ?? {}) as { id?: string }
    const { reports, open } = useResearchStore.getState()
    if (!id || !(id in reports)) return
    const { [id]: _old, ...rest } = reports
    useResearchStore.setState({ reports: rest })
    open(id)
  }
})

// ── What was read so far ─────────────────────────────────────────────

export function keepMaterial(id: string, material: KeptMaterial): void {
  put(KEPT_PREFIX + id, material, id)
}

export function keptMaterial(id: string): KeptMaterial | null {
  const kept = read(KEPT_PREFIX + id) as KeptMaterial | null
  return kept && Array.isArray(kept.pages) ? kept : null
}

// ── Finding one ──────────────────────────────────────────────────────

/** It says what is true today, as far as the terminal can tell. */
export function holds(
  { status, out, good }: ResearchEntry,
  now = Date.now(),
): boolean {
  return status === 'done' && !out && (good ? now <= good.day : false)
}

/** What there is already for an ask: a report that holds, or one on its way. */
export function existingFor(
  ask: ResearchAsk,
  now = Date.now(),
): ResearchEntry | null {
  const key = askKey(ask)
  const same = useResearchStore
    .getState()
    .items.filter((item) => item.key === key && !item.next)
  return (
    same.find(({ status }) => status === 'working') ??
    same.find((item) => holds(item, now)) ??
    null
  )
}

export const researchEntry = (id: string): ResearchEntry | undefined =>
  useResearchStore.getState().items.find((item) => item.id === id)
