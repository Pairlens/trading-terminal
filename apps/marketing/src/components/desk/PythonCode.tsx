// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// A few lines of Python in the editor's colours. Enough for the scripts on
// these pages, which hold no comments and no double quotes.
import { code } from '@pairlens/design-system/classes'

const WORDS = /('[^']*'|\b(?:import|from|def|return)\b|\b\d+(?:\.\d+)?\b)/

function tint(word: string): string | undefined {
  if (word.startsWith("'")) return code.string
  if (/^\d/.test(word)) return code.number
  if (/^(import|from|def|return)$/.test(word)) return code.key
}

export function PythonCode({ source }: { source: string }) {
  return (
    <pre className="desk-code" tabIndex={0}>
      <code>
        {source.split(WORDS).map((word, i) => {
          const className = tint(word)
          return className ? (
            <span key={i} className={className}>
              {word}
            </span>
          ) : (
            word
          )
        })}
      </code>
    </pre>
  )
}
