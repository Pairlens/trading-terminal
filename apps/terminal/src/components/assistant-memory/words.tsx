// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A translated sentence with controls in it. Translate it with `slot(name)`
 * where a control belongs, and hand the controls over by the same names: the
 * order of the words stays the translator's.
 */
import { Fragment } from 'react'
import type { ReactNode } from 'react'

const MARK = '\u0001'

export const slot = (name: string): string => `${MARK}${name}${MARK}`

export function Words({
  text,
  slots,
}: {
  text: string
  slots: Record<string, ReactNode>
}) {
  return text
    .split(MARK)
    .map((piece, i) => (
      <Fragment key={i}>{i % 2 === 1 ? slots[piece] : piece}</Fragment>
    ))
}
