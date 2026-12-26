// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What you asked, in the assistant's colour.
 *
 * It is set like a title because it is one: the answer under it is what gets
 * read, and scrolling back you look for the question. A paragraph pasted in
 * is not a title, so the type steps down as the text gets longer.
 */
export function UserTurn({
  text,
  waiting = false,
  quote,
}: {
  text: string
  /** Not sent yet: the colour is held back until it is. */
  waiting?: boolean
  /** The words the assistant asks to remember, underlined where they are. */
  quote?: string
}) {
  const at = quote ? text.indexOf(quote) : -1
  return (
    <p
      className="assistant-said"
      data-length={
        text.length > 160 ? 'long' : text.length > 70 ? 'middle' : undefined
      }
      data-waiting={waiting ? '' : undefined}
    >
      {quote && at >= 0 ? (
        <>
          {text.slice(0, at)}
          <span className="memory-quote">{quote}</span>
          {text.slice(at + quote.length)}
        </>
      ) : (
        text
      )}
    </p>
  )
}
