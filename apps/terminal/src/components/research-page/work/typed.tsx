// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Words that are being written. They come in handfuls, and stand up one after
 * the other. A word that is there does not move again.
 */
import { useState } from 'react'

import type { Piece } from '@/lib/research/names'
import { bitsOf } from '@/lib/research/names'
import { vars } from '@/components/research-page/kit'
import { Say, said } from '@/components/research-page/names/say'
import { useNames } from '@/components/research-page/names/use-names'
import { useLateness } from '@/components/research-page/work/fresh'

const APART_MS = 34
/**
 * How often a handful comes (`follow-draft.ts`). However many words are in it,
 * it is over by then: the next one must not stand up in front of it.
 */
const HANDFUL_MS = 180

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

/** One word, or a name of several, with the comma that belongs to it. */
function Word({
  pieces: [first, ...rest],
  size,
  late,
}: {
  pieces: ReadonlyArray<Piece>
  size: number | null
  late: number
}) {
  // As late as it was when it came. The ones after it are later, not this one.
  const [delay] = useState(late)
  const start = typeof first === 'string' ? first.trimStart() : first
  return (
    <>
      {typeof first === 'string' && typeof start === 'string'
        ? first.slice(0, first.length - start.length)
        : null}
      <span className="rs-word-in" style={vars({ '--late': `${delay}ms` })}>
        {said([start, ...rest], size)}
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
  size,
}: {
  text: string
  /** More of it is coming. */
  live: boolean
  caret?: boolean
  /** Of the picture of a name in it, as in `Say`. Without it, only words. */
  size?: number | null
}) {
  const names = useNames()
  const words = live ? wordsOf(text) : []
  const lateness = useLateness(words.length)
  if (!live) return size === undefined ? text : <Say size={size}>{text}</Say>
  const pieces = names && size !== undefined ? names.read(text) : [text]
  const apart = Math.min(APART_MS, HANDFUL_MS / lateness(words.length))
  return (
    <>
      {bitsOf(words, pieces).map(({ at, pieces: inside }) => (
        <Word
          key={at}
          pieces={inside}
          size={size ?? null}
          late={Math.round(lateness(at) * apart)}
        />
      ))}
      {caret ? <Caret key={words.length} /> : null}
    </>
  )
}
