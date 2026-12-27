// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report has to say that nobody has seen yet. */
import type { ResearchEntry } from '@/stores/research-store'

/** What a report writes in the notifications. */
export const RESEARCH_EVENT = 'research.report'

export type ResearchNewsKind =
  'done' | 'changed' | 'failed' | 'out' | 'answered'

export type ResearchNews = {
  kind: ResearchNewsKind
  entry: ResearchEntry
  at: number
}

function newsOf(entry: ResearchEntry): ResearchNews | null {
  const { status, readAt, finishedAt, askedAt, out, outSeen, next, answered } =
    entry
  // A newer look says it better.
  if (out && !outSeen && !next) return { kind: 'out', entry, at: out.at }
  if (answered) return { kind: 'answered', entry, at: answered.at }
  if (readAt) return null
  const at = finishedAt ?? askedAt
  if (status === 'failed') return { kind: 'failed', entry, at }
  if (status !== 'done') return null
  return { kind: entry.origin === 'again' ? 'changed' : 'done', entry, at }
}

/** The newest first. */
export const researchNews = (
  items: ReadonlyArray<ResearchEntry>,
): Array<ResearchNews> =>
  items
    .map(newsOf)
    .filter((news) => news !== null)
    .sort((a, b) => b.at - a.at)
