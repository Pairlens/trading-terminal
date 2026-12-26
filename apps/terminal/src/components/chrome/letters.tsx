// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A title in letters, for `jumpLetters`. It is read out as one text and wraps
 * between words, in languages that write no spaces too.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

type Piece = { word: string; letters: Array<string> } | ' '

function piecesOf(text: string, language: string): Array<Piece> {
  const words = new Intl.Segmenter(language, { granularity: 'word' })
  const letters = new Intl.Segmenter(language, { granularity: 'grapheme' })
  const pieces: Array<string> = []
  for (const { segment, isWordLike } of words.segment(text)) {
    const last = pieces.at(-1)
    if (!segment.trim()) pieces.push(' ')
    // A full stop belongs to the word in front of it.
    else if (!isWordLike && last && last !== ' ') {
      pieces[pieces.length - 1] = last + segment
    } else pieces.push(segment)
  }
  return pieces.map((word) =>
    word === ' '
      ? word
      : { word, letters: [...letters.segment(word)].map((l) => l.segment) },
  )
}

export function Letters({ children }: { children: string }) {
  const { i18n } = useTranslation()
  const pieces = useMemo(
    () => piecesOf(children, i18n.language),
    [children, i18n.language],
  )
  return (
    <>
      <span className="sr-only">{children}</span>
      <span aria-hidden>
        {pieces.map((piece, i) =>
          piece === ' ' ? (
            ' '
          ) : (
            <span
              key={i}
              data-word=""
              className="inline-block whitespace-nowrap"
            >
              {piece.letters.map((letter, j) => (
                <span key={j} data-letter="" className="inline-block">
                  {letter}
                </span>
              ))}
            </span>
          ),
        )}
      </span>
    </>
  )
}
