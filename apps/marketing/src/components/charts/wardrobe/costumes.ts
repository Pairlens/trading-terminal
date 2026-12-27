// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Everything a chart can wear, as data. There are 36 ready ones, from what
// somebody could trade with all day to what nobody should.
import { blend, contrast } from '../look'
import { BACKDROPS, backdropOf } from './backdrops'
import { BRUSHES, brushOf } from './brushes'
import { LETTERS, lettersOf } from './letters'
import type { ChartThemeInput } from '@pairlens/fast-financial-charts'
import type { BackdropName, Tints } from './backdrops'
import type { BrushName } from './brushes'
import type { LettersName } from './letters'
import type { Style } from './types'

export const GRIDS = {
  both: { name: 'Both ways', rows: 5, columns: 9 },
  across: { name: 'Only across', rows: 5, columns: 0 },
  tight: { name: 'Very fine', rows: 14, columns: 28 },
  none: { name: 'No lines', rows: 5, columns: 0 },
}
export type GridName = keyof typeof GRIDS

export interface Costume {
  ground: string
  /** The letters. */
  ink: string
  up: string
  down: string
  /** The grid. Worked out from the ground and the letters when left out. */
  lines?: string
  /** Two more colours for what is behind the chart. */
  tints?: readonly [string, string]
  brush: BrushName
  width: number
  round: number
  glow: number
  faces: readonly [string, string]
  backdrop: BackdropName
  letters: LettersName
  grid: GridName
}

export interface Ready extends Costume {
  name: string
}

export const FACES = [
  ['🚀', '💥'],
  ['🐂', '🐻'],
  ['🍔', '🥦'],
  ['😀', '😭'],
  ['🔥', '🧊'],
  ['🐶', '🐱'],
  ['🌻', '🍂'],
  ['🎉', '💩'],
] as const

type Few = Pick<Ready, 'name' | 'ground' | 'ink' | 'up' | 'down'> &
  Partial<Costume>

const ready = (few: Few): Ready => ({
  brush: 'blocks',
  width: brushOf(few.brush ?? 'blocks').width,
  round: 0,
  glow: 0,
  faces: FACES[0],
  backdrop: 'plain',
  letters: 'text',
  grid: 'across',
  ...few,
})

/** To trade with, from dark to light. */
const SENSIBLE: ReadonlyArray<Few> = [
  {
    name: 'Ours',
    ground: '#110e0b',
    ink: '#edebe7',
    up: '#40c786',
    down: '#e94f55',
    letters: 'mono',
    grid: 'both',
  },
  {
    name: 'A quiet night',
    ground: '#10161d',
    ink: '#d5dee8',
    up: '#8fc1e3',
    down: '#5d6b7a',
  },
  {
    name: 'An amber screen',
    ground: '#170d02',
    ink: '#ffb83d',
    up: '#ffb000',
    down: '#935f06',
    letters: 'mono',
    backdrop: 'screen',
    grid: 'both',
  },
  {
    name: 'Blue means up',
    ground: '#16181f',
    ink: '#eceef4',
    up: '#4f9dff',
    down: '#ff9d3c',
    grid: 'both',
  },
  {
    name: 'Under the pines',
    ground: '#13231c',
    ink: '#e5eddc',
    up: '#a3cf8f',
    down: '#d98a55',
    backdrop: 'dusk',
    tints: ['#3f6b50', '#1d3a2c'],
    round: 0.5,
    width: 0.7,
  },
  {
    name: 'A submarine',
    ground: '#032422',
    ink: '#8df7e0',
    up: '#3fe0c0',
    down: '#c4625a',
    brush: 'outlines',
    letters: 'future',
    grid: 'tight',
  },
  {
    name: 'Daylight',
    ground: '#ffffff',
    ink: '#14161c',
    up: '#0f9d67',
    down: '#d8344a',
    grid: 'both',
  },
  {
    name: 'The pink pages',
    ground: '#fff0e2',
    ink: '#33302e',
    up: '#0d7680',
    down: '#990f3d',
    letters: 'serif',
  },
  {
    name: 'A cup of coffee',
    ground: '#e9dcc9',
    ink: '#3a2618',
    up: '#4a2f1d',
    down: '#b9702f',
    letters: 'serif',
    round: 1,
    width: 0.62,
    backdrop: 'dusk',
    tints: ['#fff7ea', '#f6e8d2'],
  },
  {
    name: 'One ink',
    ground: '#f3f3f0',
    ink: '#111111',
    up: '#111111',
    down: '#9b9b95',
    letters: 'display',
    width: 0.5,
    grid: 'none',
  },
  {
    name: 'Lavender tea',
    ground: '#e9e3f7',
    ink: '#2f2550',
    up: '#6d4fc2',
    down: '#d3608f',
    round: 1,
    width: 0.66,
  },
  {
    name: 'A passport office',
    ground: '#dbe8df',
    ink: '#16324f',
    up: '#16566b',
    down: '#a8452f',
    letters: 'mono',
    backdrop: 'squares',
    grid: 'none',
  },
]

/** Dressed up, from light to dark. */
const DRESSED: ReadonlyArray<Few> = [
  {
    name: 'A Sunday paper',
    ground: '#fbf8f0',
    ink: '#14110d',
    up: '#14110d',
    down: '#b3261e',
    letters: 'serif',
    brush: 'line',
    backdrop: 'dots',
  },
  {
    name: 'A school notebook',
    ground: '#fdfcf3',
    ink: '#1d2f6f',
    up: '#2743b0',
    down: '#d03a3a',
    brush: 'chalk',
    backdrop: 'ruled',
    letters: 'hand',
    grid: 'none',
  },
  {
    name: 'A wanted poster',
    ground: '#e2c48f',
    ink: '#3b2008',
    up: '#3b2008',
    down: '#a5341c',
    backdrop: 'rays',
    letters: 'western',
    round: 0.3,
    width: 0.66,
    grid: 'none',
  },
  {
    name: 'A comic book',
    ground: '#ffe03d',
    ink: '#14110d',
    up: '#0f8fd8',
    down: '#f0322c',
    brush: 'comic',
    backdrop: 'dots',
    letters: 'comic',
    grid: 'none',
  },
  {
    name: 'A sweet shop',
    ground: '#ffc9e3',
    ink: '#5b1240',
    up: '#e0348b',
    down: '#7a5bd6',
    brush: 'beads',
    backdrop: 'stripes',
    letters: 'display',
    grid: 'none',
  },
  {
    name: 'A swimming pool',
    ground: '#53cae1',
    ink: '#0b1c3d',
    up: '#0b3a8c',
    down: '#167a96',
    brush: 'hills',
    backdrop: 'bubbles',
    letters: 'display',
    grid: 'none',
  },
  {
    name: 'A traffic cone',
    ground: '#ef852e',
    ink: '#14110d',
    up: '#14110d',
    down: '#ffffff',
    backdrop: 'stripes',
    letters: 'display',
    width: 0.9,
    grid: 'none',
  },
  {
    name: 'A Swiss poster',
    ground: '#d81e16',
    ink: '#ffffff',
    up: '#ffffff',
    down: '#14110d',
    letters: 'display',
    width: 0.98,
    grid: 'none',
  },
  {
    name: 'A blueprint',
    ground: '#1d3fb8',
    ink: '#ffffff',
    up: '#ffffff',
    down: '#93aaff',
    brush: 'outlines',
    backdrop: 'squares',
    letters: 'mono',
    grid: 'none',
  },
  {
    name: 'A blackboard',
    ground: '#24372e',
    ink: '#f1f3ea',
    up: '#f6f2d6',
    down: '#f29a9a',
    brush: 'chalk',
    letters: 'hand',
  },
  {
    name: 'A private bank',
    ground: '#0d0c1c',
    ink: '#e3bb5c',
    up: '#ddb049',
    down: '#77719f',
    letters: 'serif',
    backdrop: 'dusk',
    tints: ['#2c2747', '#1a1730'],
    width: 0.26,
    grid: 'none',
  },
  {
    name: 'A 1983 computer',
    ground: '#04120a',
    ink: '#5df29b',
    up: '#5df29b',
    down: '#2c9a5f',
    brush: 'pixels',
    backdrop: 'screen',
    letters: 'pixel',
    grid: 'both',
  },
]

/** To show off with, from dark to light. */
const MADNESS: ReadonlyArray<Few> = [
  {
    name: 'A sunset in 1985',
    ground: '#1a0a38',
    ink: '#ffd9f7',
    up: '#36e5ff',
    down: '#ff4fae',
    tints: ['#ff3ea5', '#ffb347'],
    brush: 'neon',
    glow: 0.5,
    backdrop: 'sunset',
    letters: 'future',
    grid: 'none',
  },
  {
    name: 'A city at night',
    ground: '#0b1026',
    ink: '#f6ecce',
    up: '#7386dc',
    down: '#4c5287',
    brush: 'towers',
    backdrop: 'stars',
    letters: 'display',
    grid: 'none',
  },
  {
    name: 'To the moon',
    ground: '#07060f',
    ink: '#ffffff',
    up: '#ffd76a',
    down: '#ff6a4d',
    brush: 'faces',
    faces: ['🚀', '💥'],
    backdrop: 'stars',
    letters: 'future',
    grid: 'none',
  },
  {
    name: 'A film about hackers',
    ground: '#010a04',
    ink: '#8dffb3',
    up: '#c2ffd8',
    down: '#25a75a',
    brush: 'letters',
    backdrop: 'code',
    letters: 'mono',
    grid: 'none',
  },
  {
    name: 'A nightclub',
    ground: '#14061f',
    ink: '#ffffff',
    up: '#00e5ff',
    down: '#ff2fd0',
    tints: ['#ffe600', '#7a2cff'],
    round: 1,
    width: 0.5,
    glow: 1,
    backdrop: 'lights',
    letters: 'display',
    grid: 'none',
  },
  {
    name: 'An arcade machine',
    ground: '#0a0a2a',
    ink: '#ffffff',
    up: '#ffe600',
    down: '#ff3860',
    brush: 'pixels',
    backdrop: 'stars',
    letters: 'pixel',
    grid: 'none',
  },
  {
    name: 'The bottom of the sea',
    ground: '#02304a',
    ink: '#d3f6ff',
    up: '#ffc04d',
    down: '#ff7a8a',
    brush: 'beads',
    backdrop: 'bubbles',
    letters: 'hand',
    grid: 'none',
  },
  {
    name: 'The 24th of December',
    ground: '#0f3d2c',
    ink: '#ffffff',
    up: '#ee3a43',
    down: '#4cbf78',
    brush: 'canes',
    backdrop: 'snow',
    letters: 'western',
    grid: 'none',
  },
  {
    name: 'Bulls and bears',
    ground: '#ffd9a0',
    ink: '#4a2508',
    up: '#8a4b14',
    down: '#6a5a50',
    brush: 'faces',
    faces: ['🐂', '🐻'],
    backdrop: 'rays',
    letters: 'western',
    grid: 'none',
  },
  {
    name: 'Lunch',
    ground: '#fffaf2',
    ink: '#5c1410',
    up: '#c2571a',
    down: '#2f8a3b',
    tints: ['#e03a2e', '#ffd23f'],
    brush: 'faces',
    faces: ['🍔', '🥦'],
    backdrop: 'cloth',
    letters: 'comic',
    grid: 'none',
  },
  {
    name: 'A box of toys',
    ground: '#ffd52e',
    ink: '#14110d',
    up: '#d9232e',
    down: '#1666c9',
    brush: 'bricks',
    backdrop: 'plain',
    letters: 'display',
    grid: 'none',
  },
  {
    name: 'A birthday cake',
    ground: '#ffc4dc',
    ink: '#5a1038',
    up: '#e8368f',
    down: '#4c7fe0',
    tints: ['#ffffff', '#ffb400'],
    brush: 'cake',
    backdrop: 'confetti',
    letters: 'comic',
    grid: 'none',
  },
]

export const COSTUMES = [...SENSIBLE, ...DRESSED, ...MADNESS].map(ready)

const WHITE = '#ffffff'
const BLACK = '#000000'
const farFrom = (ground: string) =>
  contrast(WHITE, ground) > contrast(BLACK, ground) ? WHITE : BLACK

/** The colour somebody picked for the letters, as far from the ground as it has
 * to be to read them. The whole section wears them, its buttons too. */
export function legible(ink: string, ground: string, least = 4.6): string {
  const end = farFrom(ground)
  for (let share = 0; share < 1; share += 0.1) {
    const tried = blend(ink, end, share)
    if (contrast(tried, ground) >= least) return tried
  }
  return end
}

export const quietOf = ({ ground, ink }: Costume) =>
  legible(blend(ground, legible(ink, ground), 0.74), ground)

export const linesOf = ({ lines, ground, ink }: Costume) =>
  lines ?? blend(ground, legible(ink, ground), 0.13)

export const tintsOf = (wears: Costume): Tints => ({
  ground: wears.ground,
  ink: legible(wears.ink, wears.ground),
  up: wears.up,
  down: wears.down,
  one: wears.tints?.[0] ?? wears.up,
  two: wears.tints?.[1] ?? wears.down,
})

export const styleOf = (wears: Costume, seriesId: string): Style => {
  const { dials } = brushOf(wears.brush)
  return {
    seriesId,
    width: dials.includes('width') ? wears.width : 0.8,
    round: dials.includes('round') ? wears.round : 0,
    glow: dials.includes('glow') ? wears.glow : 0,
    ground: wears.ground,
    ink: legible(wears.ink, wears.ground),
    up: wears.up,
    down: wears.down,
    faces: wears.faces,
  }
}

/** Just the library's own candles. */
export const isStock = (wears: Costume) => {
  const { brush, width, round, glow, backdrop } = wears
  return (
    brush === 'blocks' &&
    width === 0.8 &&
    round === 0 &&
    glow === 0 &&
    backdrop === 'plain'
  )
}

/** What the library is told. It draws the letters and the grid. When there is
 * something behind the chart, it paints no ground of its own. */
export function themeOf(wears: Costume) {
  const { ground, up, down, letters, grid } = wears
  const { family, size = 1 } = lettersOf(letters)
  const ink = legible(wears.ink, ground)
  const under = wears.backdrop === 'plain' ? ground : 'transparent'
  return {
    background: under,
    axisBackground: under,
    grid: grid === 'none' ? 'transparent' : linesOf(wears),
    axisText: quietOf(wears),
    axisLabelText: ground,
    upCandle: up,
    downCandle: down,
    crosshair: quietOf(wears),
    hudBg: ground,
    hudText: ink,
    fontFamilyMono: family,
    fontSizeAxis: Math.round(14 * size),
    fontSizeHud: Math.round(14 * size),
    indicator: { volume: { up: ground, down: ground } },
    layout: {
      priceAxisWidth: 72,
      timeAxisHeight: 28,
      gridRows: GRIDS[grid].rows,
      gridColumns: GRIDS[grid].columns,
      labelHeight: 20,
      labelRadius: 5,
    },
  } satisfies ChartThemeInput
}

/** What to call a look that has no name yet: "Toy bricks in the snow". */
export function nameOf({ brush, faces, backdrop }: Costume): string {
  const { name, called = name } = brushOf(brush)
  const what = brush === 'faces' ? faces.join(' and ') : called
  return `${what} ${backdropOf(backdrop).where}`
}

/** The same colour, `by` degrees further round the wheel. */
function turn(color: string, by: number): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  const high = Math.max(r, g, b)
  const low = Math.min(r, g, b)
  const span = high - low
  if (!span) return color
  const sixth =
    high === r
      ? (g - b) / span
      : high === g
        ? 2 + (b - r) / span
        : 4 + (r - g) / span
  const next = (((sixth + by / 60) % 6) + 6) % 6
  const channel = (offset: number) => {
    const at = (offset + next) % 6
    return high - span * Math.max(0, Math.min(at, 4 - at, 1))
  }
  return `#${[channel(5), channel(3), channel(1)]
    .map((value) => Math.round(value).toString(16).padStart(2, '0'))
    .join('')}`
}

/** Every colour of it, further round the wheel. Yellow is far lighter than blue,
 * so what would disappear into the ground on the way gets lighter or darker. */
export function turned(wears: Costume, by: number): Costume {
  if (!by) return wears
  const { lines, tints } = wears
  const ground = turn(wears.ground, by)
  const seen = (color: string, least: number) =>
    legible(turn(color, by), ground, least)
  return {
    ...wears,
    ground,
    ink: seen(wears.ink, 4.6),
    up: seen(wears.up, 2),
    down: seen(wears.down, 2),
    lines: lines && turn(lines, by),
    tints: tints && [turn(tints[0], by), turn(tints[1], by)],
  }
}

/** How far two colours are from each other: 0 is the same, 441 black and white. */
export const apart = (one: string, other: string) =>
  Math.hypot(
    ...[1, 3, 5].map(
      (at) =>
        parseInt(one.slice(at, at + 2), 16) -
        parseInt(other.slice(at, at + 2), 16),
    ),
  )

/** One nobody has seen before, that can still be read. */
export function madeUp(random = Math.random): Costume {
  const one = <T>(from: ReadonlyArray<T>) =>
    from[Math.floor(random() * from.length)]
  // Pure red with some white or black in it, turned to where it goes.
  const color = (hue: number, light: number, rich: number) =>
    turn(
      blend(
        light > 0.5 ? '#ffffff' : '#000000',
        '#ff0000',
        rich * (light > 0.5 ? 2 * (1 - light) : 2 * light),
      ),
      hue,
    )
  const hue = random() * 360
  const dark = random() < 0.5
  const ground = color(
    hue,
    dark ? 0.04 + random() * 0.1 : 0.6 + random() * 0.34,
    0.9,
  )
  const seen = (start: number) => {
    // Lighter or darker until it is there on that ground.
    const picked = color(start, 0.5, 1)
    return legible(picked, ground, 3.2)
  }
  const away = 70 + random() * 100
  const up = seen(hue + away)
  // On some grounds two hues end up nearly white both.
  let far = away + 70 + random() * 110
  let down = seen(hue + far)
  for (let tried = 0; tried < 12 && apart(up, down) < 110; tried++)
    down = seen(hue + (far += 30))
  const brush = one(Object.keys(BRUSHES) as Array<BrushName>)
  return {
    ground,
    ink: legible(color(hue + 180, dark ? 0.9 : 0.12, 0.9), ground, 7),
    up,
    down,
    tints: [seen(hue + 40), seen(hue + 200)],
    brush,
    width: Math.round((0.45 + random() * 0.5) * 20) / 20,
    round: one([0, 0, 0.4, 1]),
    glow: random() < 0.25 ? 0.6 : 0,
    faces: one(FACES),
    backdrop: one(Object.keys(BACKDROPS) as Array<BackdropName>),
    letters: one(Object.keys(LETTERS) as Array<LettersName>),
    grid: one(['none', 'none', 'across', 'both'] as const),
  }
}
