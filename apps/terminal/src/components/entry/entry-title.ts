// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The title of an entry page, as big as its language allows. The English is
// drawn at `size`; a longer sentence, or a script that needs taller lines, gets
// smaller until it fits the room, so it never runs off the top of the page.
import type { CSSProperties } from 'react'
import { fitTitle } from '@/lib/fit-title'

/** Drawn pixels (`--u`), as in `entry.css`. */
interface Room {
  size: number
  width: number
  height: number
}

const LEADING = 0.86

/** Goes with `entryTitle`, which says how big. */
export const ENTRY_TITLE =
  'text-[calc(var(--u)*var(--title-phone))] leading-[0.86] @min-[640px]/entry:text-[calc(var(--u)*var(--title-page))]'

export function entryTitle(
  text: string,
  { page, phone }: { page: Room; phone: Room },
): CSSProperties {
  return {
    '--title-page': fitTitle(text, { ...page, leading: LEADING }),
    '--title-phone': fitTitle(text, { ...phone, leading: LEADING }),
  } as CSSProperties
}
