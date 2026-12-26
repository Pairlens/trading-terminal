// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Placed } from '@/components/research-page/blocks/plot'

/** A few words next to a point of a drawing. */
export function NoteAt({
  at,
  title,
  text,
}: {
  at: Placed
  title: string
  text?: string
}) {
  return (
    <span
      className="rs-note-at"
      style={{
        left: at.left,
        top: at.top,
        textAlign: at.align,
        transform: at.align === 'right' ? 'translateX(-100%)' : undefined,
      }}
    >
      {title}
      {text ? <small>{text}</small> : null}
    </span>
  )
}
