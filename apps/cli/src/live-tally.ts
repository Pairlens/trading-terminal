// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What live orders came to in the last 24 hours, against the limit for a day.
 *
 * A limit per order does not stop a loop that sends the same small order two
 * hundred times, and a loop is how an agent goes wrong. Every live order
 * writes its worth down BEFORE it is sent, one line at the end of a file, and
 * takes it back when the exchange refuses it. An order that gets no answer
 * stays counted.
 *
 * Two orders at the same moment both write first and then read, and the line
 * further down is the one that finds the limit used up. A check before the
 * write would let both through.
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { cliConfigPath } from './cli-config'

const DAY_MS = 24 * 60 * 60 * 1000

type Entry = { id: string; at: number; usd: number }

export function tallyPath(configPath = cliConfigPath()): string {
  return join(dirname(configPath), 'cli-live-orders.jsonl')
}

function add(path: string, line: Entry | { undo: string }): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  appendFileSync(path, `${JSON.stringify(line)}\n`, { mode: 0o600 })
}

type Line = Partial<Entry & { undo: string }>

/** Null for a line that is empty, or that a crash cut in half. */
function parseLine(line: string): Line | null {
  try {
    const parsed: unknown = JSON.parse(line)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/** What still counts, in the order it was written. */
function readEntries(path: string, now: number): Array<Entry> {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return []
    throw error
  }
  const entries: Array<Entry> = []
  const undone = new Set<string>()
  for (const line of text.split('\n')) {
    const parsed = parseLine(line)
    if (parsed === null) continue
    if (typeof parsed.undo === 'string') undone.add(parsed.undo)
    else if (
      typeof parsed.id === 'string' &&
      typeof parsed.at === 'number' &&
      typeof parsed.usd === 'number' &&
      now - parsed.at < DAY_MS
    ) {
      entries.push({ id: parsed.id, at: parsed.at, usd: parsed.usd })
    }
  }
  return entries.filter(({ id }) => !undone.has(id))
}

const sum = (entries: Array<Entry>) =>
  entries.reduce((total, { usd }) => total + usd, 0)

export function spentToday(path = tallyPath(), now = Date.now()): number {
  return sum(readEntries(path, now))
}

export type Reservation =
  | { fits: true; takeBack: () => void }
  /** `spentUsd` is what the day had come to without this order. */
  | { fits: false; spentUsd: number }

export function reserve(
  usd: number,
  maxDayUsd: number,
  path = tallyPath(),
  now = Date.now(),
): Reservation {
  const id = crypto.randomUUID()
  add(path, { id, at: now, usd })
  const takeBack = () => add(path, { undo: id })
  const entries = readEntries(path, now)
  const mine = entries.findIndex((entry) => entry.id === id)
  // A file that does not give back what was just written counts nothing.
  if (mine === -1)
    throw new Error(`Cannot keep count of live orders in ${path}`)
  const before = sum(entries.slice(0, mine))
  if (before + usd <= maxDayUsd) return { fits: true, takeBack }
  takeBack()
  return { fits: false, spentUsd: before }
}
