// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Has text from the web reached this conversation?
 *
 * A page can be written to steer the model that reads it, and a model cannot
 * always tell a page's instructions from the user's. The prompt tells it to,
 * which is not a guarantee. So from the first read on, every order in that
 * conversation waits for a tap, allowed without one or not. Only somebody who is
 * told so on the card can say that it goes on (`evenAfterWeb`).
 *
 * It counts articles, pages and reports. The names of tokens and collections
 * are written by strangers too, but are a few words long and in nearly every
 * market read; counting those would pause everything, always.
 */
import type { UIMessage } from 'ai'

/** Published by a Web panel with a page in it, so it is not always there. */
export const READ_WEB_PAGE = 'read_web_page'

export const OUTSIDE_TEXT_TOOLS = [
  'web_search',
  'deep_research',
  'read_research',
  'get_news',
  READ_WEB_PAGE,
]

/** For the model, wherever it asks what it may do without a tap. */
export const AUTO_APPROVAL_PAUSED =
  'Their permission to place orders without asking is paused for the rest of this conversation, because it has read text from the web.'

/**
 * A read that failed brought nothing in, and neither did a report that has
 * only been started. One we cannot see counts.
 */
export function bringsOutsideText(toolName: string, output: unknown): boolean {
  if (!OUTSIDE_TEXT_TOOLS.includes(toolName)) return false
  if (typeof output !== 'object' || output === null) return true
  return !(
    'error' in output ||
    (toolName === 'deep_research' &&
      'state' in output &&
      output.state === 'working')
  )
}

/**
 * True for the rest of the conversation. Every later answer carries the mark in
 * its metadata, so it outlives the message with the read in it: a long thread
 * loses its oldest messages.
 */
export function readOutsideText(messages: ReadonlyArray<UIMessage>): boolean {
  return messages.some(
    ({ metadata, parts }) =>
      (metadata as { readOutside?: unknown } | undefined)?.readOutside ===
        true ||
      parts.some(
        (part) =>
          part.type.startsWith('tool-') &&
          'state' in part &&
          part.state === 'output-available' &&
          bringsOutsideText(part.type.slice('tool-'.length), part.output),
      ),
  )
}
