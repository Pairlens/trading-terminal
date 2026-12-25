// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What happens between a question and its answer, as one list: the model
 * thinking, and the tools it reached for. The rules about it live here,
 * apart from the line that draws it, so they can be tested without a page.
 */
import type { NormalizedToolPart } from '@/components/copilot/tool-part'

export type WorkItem =
  | { kind: 'reasoning'; text: string }
  | { kind: 'tool'; tool: NormalizedToolPart }

/** Longest subject a line carries. A search can be a whole sentence. */
const SUBJECT_LIMIT = 60

/** Terminal states. Anything else is still in flight. */
export function isSettled(tool: NormalizedToolPart): boolean {
  return tool.state === 'output-available' || tool.state === 'output-error'
}

export function toolsIn(items: Array<WorkItem>): Array<NormalizedToolPart> {
  return items.flatMap((item) => (item.kind === 'tool' ? [item.tool] : []))
}

/**
 * Nothing worth a line. Some providers send a reasoning part with no words in
 * it, because they keep the thinking to themselves.
 */
export function isEmptyWork(items: Array<WorkItem>): boolean {
  return items.every((item) => item.kind === 'reasoning' && !item.text.trim())
}

/**
 * The call the run is on: the newest one with no result yet, or else the last
 * one that came back. Most calls answer in a tenth of a second and the model
 * then reads what it got, so a call stays the news until thinking follows it.
 */
export function currentTool(items: Array<WorkItem>): NormalizedToolPart | null {
  const last = items.at(-1)
  if (last?.kind !== 'tool') return null
  const pending = toolsIn(items).filter((tool) => !isSettled(tool))
  return pending.at(-1) ?? last.tool
}

/**
 * What a call is about, in the words of its own arguments: the pair it reads,
 * or what it searches for. "Reading the order book" three times in a row says
 * nothing; with the pair it says it is comparing them.
 *
 * Null while the arguments are still arriving, or the line would spell the
 * pair out letter by letter.
 */
export function toolSubject(tool: NormalizedToolPart): string | null {
  if (tool.state === 'input-streaming') return null
  const input = tool.input
  const value = [input?.pair, input?.symbol, input?.query].find(
    (candidate): candidate is string =>
      typeof candidate === 'string' && candidate.trim() !== '',
  )
  if (!value) return null
  const subject = value.trim()
  return subject.length > SUBJECT_LIMIT
    ? `${subject.slice(0, SUBJECT_LIMIT).trimEnd()}…`
    : subject
}
