// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Did the user really say that?
 *
 * The model proposes what to remember, and a model can be steered by a page
 * it has read. So it has to quote the user, and the quote is looked up here,
 * in the messages the user typed. Not found means not asked. The place it was
 * found in is also what gets underlined in their message.
 */
import type { UIMessage } from 'ai'

export type OwnWords = {
  messageId: string
  /** Where in the message's text, as it was typed. */
  start: number
  end: number
}

/** Shorter than this is a "yes" or a ticker, found in any message. */
const MIN_CHARS = 4

/** What a message carries when the user wrote it. */
export const TYPED = { typed: true } as const

/**
 * The terminal sends messages in the user's name too: a starter, a check the
 * assistant planned, a question from a panel. Those can hold anything, a
 * headline included, so only one that is marked counts as the user's.
 */
export function isTypedByUser({ role, metadata }: UIMessage): boolean {
  return (
    role === 'user' &&
    (metadata as { typed?: unknown } | undefined)?.typed === true
  )
}

export function textOfMessage({ parts }: Pick<UIMessage, 'parts'>): string {
  return parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')
}

/** Letters and digits only, each with where it was in the text. */
function bare(text: string): { chars: Array<string>; at: Array<number> } {
  const chars: Array<string> = []
  const at: Array<number> = []
  let offset = 0
  for (const char of text) {
    for (const plain of char.normalize('NFKC').toLowerCase())
      if (/[\p{L}\p{N}%]/u.test(plain)) {
        chars.push(plain)
        at.push(offset)
      }
    offset += char.length
  }
  return { chars, at }
}

/** The newest message that holds these words, whatever its commas are. */
export function findOwnWords(
  messages: ReadonlyArray<UIMessage>,
  quote: string,
): OwnWords | null {
  const wanted = bare(quote).chars
  if (wanted.length < MIN_CHARS) return null
  for (const message of [...messages].reverse()) {
    if (!isTypedByUser(message)) continue
    const text = textOfMessage(message)
    const { chars, at } = bare(text)
    const from = indexOfRun(chars, wanted)
    if (from < 0) continue
    const last = at[from + wanted.length - 1]
    return {
      messageId: message.id,
      start: at[from],
      end: last + String.fromCodePoint(text.codePointAt(last) ?? 0).length,
    }
  }
  return null
}

function indexOfRun(
  chars: ReadonlyArray<string>,
  run: ReadonlyArray<string>,
): number {
  for (let from = 0; from + run.length <= chars.length; from += 1)
    if (run.every((char, i) => chars[from + i] === char)) return from
  return -1
}

/**
 * Is this number in the text, however it was written? "1,550", "1.550" and
 * "1.55k" are all 1550: people type prices the way their country does.
 */
export function saysNumber(text: string, value: number): boolean {
  const written = text
    .normalize('NFKC')
    .matchAll(/\d+(?:[.,'’ ]\d+)*(\s?[kKmM](?![\p{L}]))?/gu)
  for (const [match, suffix] of written) {
    const unit = suffix?.trim().toLowerCase()
    const times = unit === 'k' ? 1_000 : unit === 'm' ? 1_000_000 : 1
    const digits = suffix ? match.slice(0, -suffix.length) : match
    if (readings(digits).some((read) => close(read * times, value))) return true
  }
  return false
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 1e-9

/** Every number that somebody might have meant by these digits. */
function readings(digits: string): Array<number> {
  const whole = digits.replace(/[.,'’ ]/g, '')
  const cut = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','))
  if (cut < 0) return [Number(whole), ...digits.split(/['’ ]/).map(Number)]
  const decimals = digits.length - cut - 1
  return [
    Number(whole),
    Number(`${whole.slice(0, -decimals)}.${whole.slice(-decimals)}`),
    // "63,56" can be a list of two just as well.
    ...digits.split(/[.,'’ ]/).map(Number),
  ]
}

/**
 * A key or a password has no place here, however it was asked. A run of
 * letters and digits this long is never a word.
 */
export function looksLikeSecret(text: string): boolean {
  return text.split(/\s+/).some((word) => word.length >= 24 && /\d/.test(word))
}
