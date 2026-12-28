// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { InstrumentClass } from '@pairlens/shared/market-ref'

/**
 * The class names of the system, typed. Both halves read them from here: an
 * Astro file writes `class={ground('iris', 'band')}`, and the React components
 * in this package are the same calls with markup around them.
 *
 * They carry no size and no colour of their own. Which stylesheet is loaded,
 * `site.css` or `terminal.css`, decides those.
 */

/** The six brand fields. Flat colour with ink text, in both modes and in every
 * theme. In the terminal, green stays out: there it means money. */
export const FIELDS = [
  'iris',
  'gold',
  'green',
  'cyan',
  'orange',
  'magenta',
] as const
export type Field = (typeof FIELDS)[number]

/** Anything a single element can be coloured with: a field, or the asset class
 * it belongs to. */
export type Hue = Field | `asset-${InstrumentClass}`

/** What a section stands on. `page` is the theme's background, `panel` its card,
 * `cream` the one light section of a page. */
export type GroundName = 'page' | 'panel' | 'cream' | Field

type Part = string | false | null | undefined

/** Joins class names and drops the empty ones. */
export function cx(...parts: Array<Part>): string {
  return parts.filter(Boolean).join(' ')
}

/** `hue('gold')`, `hue('asset-perp')`: the colour of one element. */
export function hue(name: Hue): string {
  return `pds-${name}`
}

/** What a tile can be: a field, an asset class, or `cream` for the one that
 * would have the colour of the section it stands on. */
export type TileHue = Hue | 'cream'

/** The colour of a tile, and of anything that grows out of one. */
export function tileHue(name: TileHue): string {
  return name === 'cream' ? 'pds-tile-cream' : hue(name)
}

const FLAT_GROUNDS: Partial<Record<GroundName, string>> = {
  page: 'pds-ground',
  panel: 'pds-panel',
  cream: 'pds-cream',
}

/** The ground of a section. Text, bubbles, buttons and chips inside follow it.
 * `'band'` adds the room a section leaves around itself. */
export function ground(name: GroundName, band?: 'band'): string {
  return cx(
    FLAT_GROUNDS[name] ?? `pds-field ${hue(name as Field)}`,
    band && 'pds-band',
  )
}

export type ButtonVariant = 'main' | 'second' | 'solid' | 'buy' | 'sell'
export type ButtonSize = 'small' | 'default' | 'large'

export interface ButtonLook {
  /** `main` once per view. `buy` and `sell` exist in the terminal only and move
   * money. `solid` is for what looks like an order and moves none. */
  variant?: ButtonVariant
  /** `large` is the 40px order button in the terminal. */
  size?: ButtonSize
}

export function button({
  variant = 'main',
  size = 'default',
}: ButtonLook = {}): string {
  return cx(
    'pds-button',
    variant !== 'main' && `pds-button-${variant}`,
    size !== 'default' && `pds-button-${size}`,
  )
}

export function round(size: ButtonSize = 'default'): string {
  return cx('pds-round', size !== 'default' && `pds-round-${size}`)
}

export interface ChipLook {
  /** What it turns into when it is chosen. Left out, it takes the ground's. */
  hue?: Hue
  /** `small` is the 26px chip of the terminal's header bar. */
  size?: 'small' | 'default'
  /** At rest on a surface of its own instead of bare text. */
  filled?: boolean
  /** Chosen without colour, for a choice made all day next to live numbers: the
   * timeframe, the order type, a preset amount. */
  calm?: boolean
}

export function chip({ hue: tint, size, filled, calm }: ChipLook = {}): string {
  return cx(
    'pds-chip',
    size === 'small' && 'pds-chip-small',
    filled && 'pds-chip-filled',
    calm && 'pds-chip-calm',
    tint && hue(tint),
  )
}

/** The words. One class each, because a Tailwind `text-*` size next to a
 * `text-*` colour gets dropped by tailwind-merge. */
export const type = {
  heading: 'pds-heading',
  bubble: 'pds-bubble',
  answer: 'pds-answer',
  answerLargest: 'pds-answer pds-answer-largest',
  title: 'pds-title',
  lead: 'pds-lead',
  body: 'pds-body',
  quiet: 'pds-quiet',
  link: 'pds-link',
} as const

/** The four tints of a code block, next to its plain text. */
export const code = {
  quiet: 'pds-code-quiet',
  key: 'pds-code-key',
  string: 'pds-code-string',
  number: 'pds-code-number',
} as const

/** The order the fields are handed out in when a list needs one each. */
const FIELD_ORDER: ReadonlyArray<Field> = [
  'iris',
  'gold',
  'green',
  'orange',
  'cyan',
  'magenta',
]

/** The field for item `index` of a list. In the terminal pass `money: true`,
 * which leaves green out. */
export function fieldAt(
  index: number,
  options: { money?: boolean } = {},
): Field {
  const order = options.money
    ? FIELD_ORDER.filter((name) => name !== 'green')
    : FIELD_ORDER
  return order[index % order.length]
}

/**
 * The asset classes in the order every tab strip shows them. Gold and orange
 * are the closest pair of the seven, then iris and magenta, so neither pair may
 * touch: Stocks sits between the first, Predictions between the second.
 */
export const ASSET_ORDER: ReadonlyArray<InstrumentClass> = [
  'spot',
  'stocks',
  'perp',
  'dex',
  'prediction',
  'memecoin',
  'nft',
]
