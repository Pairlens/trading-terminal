// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Words that are being written. They come in handfuls, and stand up one after
 * the other. A word that is there does not move again.
 */
import { useState } from 'react'

import { vars } from '@/components/research-page/kit'
import { useLateness } from '@/components/research-page/work/fresh'

/** A handful is over before the next one is there. */
const APART_MS = 34
const MOST_APART = 10

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'word' })
    : null

/** Japanese has no spaces to cut at, and a comma belongs to its word. */
export function wordsOf(text: string): Array<string> {
  if (!segmenter || /\s/.test(text.slice(0, 60)))
    return text.match(/\s*\S+/g) ?? []
  const words: Array<string> = []
  for (const { segment, isWordLike } of segmenter.segment(text))
    if (isWordLike || words.length === 0) words.push(segment)
    else words[words.length - 1] += segment
  return words
}

function Word({ text, late }: { text: string; late: number }) {
  // As late as it was when it came. The ones after it are later, not this one.
  const [delay] = useState(late)
  const word = text.trimStart()
  return (
    <>
      {text.slice(0, text.length - word.length)}
      <span
        className="rs-word-in"
        style={vars({
          '--late': `${Math.min(delay, MOST_APART) * APART_MS}ms`,
        })}
      >
        {word}
      </span>
    </>
  )
}

/** Where it goes on. Only in a pause: while words come, they show it. */
export function Caret() {
  return <i className="rs-caret" aria-hidden />
}

export function Typed({
  text,
  live,
  caret = false,
}: {
  text: string
  /** More of it is coming. */
  live: boolean
  caret?: boolean
}) {
  const words = live ? wordsOf(text) : []
  const lateness = useLateness(words.length)
  if (!live) return text
  return (
    <>
      {words.map((word, i) => (
        <Word key={i} text={word} late={lateness(i)} />
      ))}
      {caret ? <Caret key={words.length} /> : null}
    </>
  )
}
