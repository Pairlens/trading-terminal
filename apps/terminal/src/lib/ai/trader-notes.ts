// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the user tells the assistant about themselves: how they trade, and how
 * they like to be answered. Two notes in their own words, read with every
 * question.
 *
 * They ask about style and rules and nothing else. Income, savings, a risk
 * score or what somebody should buy is the start of personal investment
 * advice, which Pairlens does not give, so no field here may ever ask for it.
 *
 * A note is a wish, not a setting. It is told to the model and read by nothing
 * else: the limits on an order, paper or live, and who confirms it are decided
 * in code that never sees this file.
 */
export const TRADER_NOTES_KEY = 'assistant.notes'

/** Enough for a page of rules, and little enough to send every time. */
export const NOTE_LIMIT = 1_500

export type TraderNotes = {
  /** What they trade, on which timeframes, and the rules they keep. */
  trade: string
  /** Length, tone, what to leave out. */
  answer: string
}

export const NO_NOTES: TraderNotes = { trade: '', answer: '' }

/** What was stored, made safe to use: another version or device wrote it. */
export function readTraderNotes(stored: unknown): TraderNotes {
  const { trade, answer } = (stored ?? {}) as Record<string, unknown>
  const text = (value: unknown) =>
    typeof value === 'string' ? value.slice(0, NOTE_LIMIT) : ''
  return { trade: text(trade), answer: text(answer) }
}

/** The notes as they are now, for a caller that is not on screen. */
export function storedTraderNotes(): TraderNotes {
  try {
    const raw = localStorage.getItem(`pairlens:${TRADER_NOTES_KEY}`)
    return readTraderNotes(raw ? JSON.parse(raw) : null)
  } catch {
    return NO_NOTES
  }
}

/** One note between tags of its own, which its text cannot close. */
export function noteBlock(tag: string, text: string): string | null {
  const own = text.replace(new RegExp(`</?${tag}>`, 'gi'), '').trim()
  return own ? `<${tag}>\n${own}\n</${tag}>` : null
}
