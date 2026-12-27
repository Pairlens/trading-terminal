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

export type ThoughtPiece = { text: string; as: 'title' | 'strong' | 'plain' }

/** `**Calculating the EMA**`, or the start of one that is still arriving. */
const BOLD = /\*\*([^*\n]+)(?:\*{1,2}|$)/g

/**
 * Thinking comes as Markdown with one mark in it: OpenAI puts a title in
 * asterisks over each step, now and then right behind the last sentence of the
 * step before. A whole renderer for that would also draw links and pictures.
 */
export function thoughtPieces(text: string): Array<ThoughtPiece> {
  const pieces: Array<ThoughtPiece> = []
  const plain = (between: string) => {
    if (between.trim()) pieces.push({ text: between, as: 'plain' })
  }
  let from = 0
  for (const match of text.matchAll(BOLD)) {
    const end = match.index + match[0].length
    const title = end === text.length || text[end] === '\n'
    const before = text.slice(from, match.index)
    plain(title ? before.trimEnd() : before)
    pieces.push({ text: match[1].trim(), as: title ? 'title' : 'strong' })
    from = title ? end + /^\n*/.exec(text.slice(end))![0].length : end
  }
  // Two asterisks with nothing behind them yet.
  plain(text.slice(from).replace(/\*+$/, '').trimEnd())
  return pieces
}
