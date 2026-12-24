// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { brush as beads } from './beads'
import { brush as blocks } from './blocks'
import { brush as bricks } from './bricks'
import { brush as cake } from './cake'
import { brush as canes } from './canes'
import { brush as chalk } from './chalk'
import { brush as comic } from './comic'
import { brush as faces } from './faces'
import { brush as hills } from './hills'
import { brush as letters } from './letters'
import { brush as line } from './line'
import { brush as neon } from './neon'
import { brush as outlines } from './outlines'
import { brush as pixels } from './pixels'
import { brush as towers } from './towers'
import type { Brush } from '../types'

export type Dial = 'width' | 'round' | 'glow'

interface Known {
  /** On its button. */
  name: string
  /** In the name of a look that somebody made: "Beads in the snow". */
  called?: string
  brush: Brush
  /** How much of its place a candle takes when nobody says. */
  width: number
  dials: ReadonlyArray<Dial>
  /** Something on it moves by itself. */
  alive?: boolean
}

export const BRUSHES = {
  blocks: {
    name: 'Plain',
    called: 'Candles',
    brush: blocks,
    width: 0.8,
    dials: ['width', 'round', 'glow'],
  },
  outlines: {
    name: 'Outlines',
    brush: outlines,
    width: 0.7,
    dials: ['width', 'round', 'glow'],
  },
  line: {
    name: 'A line',
    brush: line,
    width: 0.3,
    dials: ['width', 'round'],
  },
  hills: { name: 'Hills', brush: hills, width: 0.8, dials: [] },
  chalk: {
    name: 'Chalk',
    brush: chalk,
    width: 0.7,
    dials: ['width', 'glow'],
  },
  comic: {
    name: 'Comic',
    called: 'Comic candles',
    brush: comic,
    width: 0.62,
    dials: ['width', 'round', 'glow'],
  },
  neon: {
    name: 'Neon',
    brush: neon,
    width: 0.56,
    dials: ['width', 'round', 'glow'],
  },
  pixels: {
    name: 'Pixels',
    brush: pixels,
    width: 0.84,
    dials: ['width', 'glow'],
  },
  bricks: {
    name: 'Toy bricks',
    brush: bricks,
    width: 0.84,
    dials: ['width', 'glow'],
  },
  beads: {
    name: 'Beads',
    brush: beads,
    width: 0.8,
    dials: ['width', 'glow'],
  },
  canes: {
    name: 'Candy canes',
    brush: canes,
    width: 0.72,
    dials: ['width', 'glow'],
  },
  cake: {
    name: 'Birthday candles',
    brush: cake,
    width: 0.56,
    dials: ['width', 'glow'],
    alive: true,
  },
  towers: {
    name: 'Skyscrapers',
    brush: towers,
    width: 0.94,
    dials: ['width', 'glow'],
    alive: true,
  },
  letters: {
    name: 'Words',
    brush: letters,
    width: 0.8,
    dials: ['width', 'glow'],
  },
  faces: {
    name: 'Emoji',
    brush: faces,
    width: 0.94,
    dials: ['width', 'glow'],
  },
} satisfies Record<string, Known>

export type BrushName = keyof typeof BRUSHES

export const brushOf = (name: BrushName): Known => BRUSHES[name]
