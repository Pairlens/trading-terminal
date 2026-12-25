// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the pages under /charts have in common: shelves with things on them, and
// how big the picture of each thing is.
import type { Field } from '@pairlens/design-system/classes'
import { HEX } from '@/components/plugin/page'

/** One thing with a card of its own. */
export interface Item<TType extends string = string> {
  /** Its place in the page: /charts/indicators#bollinger-bands. */
  slug: string
  name: string
  says: string
  /** What the library calls it. */
  type: TType
}

export interface Shelf<TItem extends Item = Item> {
  /** For the button that goes there. */
  name: string
  question: string
  answer: string
  on: Field
  items: ReadonlyArray<TItem>
}

export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/%/g, 'percent ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Where the button of a shelf goes. An item may have the name of its shelf:
 * Volume does. */
export const shelfId = ({ name }: { name: string }) => `all-${slugOf(name)}`

export const allOf = <TItem extends Item>(
  shelves: ReadonlyArray<Shelf<TItem>>,
) => shelves.flatMap(({ items }) => items)

/** The colour of a shelf, for a chart, which takes plain values. */
export const inkOn = ({ on }: Pick<Shelf, 'on'>) => HEX[on]

/** A card is one, two or four cells big. */
export type Cells = 1 | 2 | 4

/** Four cells a row, and no hole at the end of the last one. The first of a
 * shelf is always the biggest, and a long shelf has another big one every now
 * and then. */
export function cellsOf(count: number): Array<Cells> {
  const cells = Array.from({ length: count }, (): Cells => 1)
  if (count < 4) return cells.map(() => 4)
  const every = 12
  for (let at = 0; at < count - 3; at += every) cells[at] = 4
  let left = (4 - (cells.reduce<number>((sum, one) => sum + one, 0) % 4)) % 4
  // The missing cells go to the ones at the end, which become wide.
  for (let at = count - 1; left > 0; at -= 1, left -= 1) cells[at] = 2
  return cells
}
