// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What can stand behind a chart. Every one is a few layers of plain CSS in the
// colours of the look, so it goes with any colours somebody picks, and "Copy the
// code" can hand it out. A layer that moves goes on by exactly one tile.
import { blend, contrast } from '../look'
import { dice } from './paint'
import type { CSSProperties } from 'react'

export interface Tints {
  ground: string
  ink: string
  up: string
  down: string
  one: string
  two: string
}

export interface Layer {
  style: CSSProperties
  /** Where it goes and in how many seconds. It only moves on the page. */
  drift?: { x?: number; y?: number; seconds: number }
}

const mix = (color: string, share: number, into: string) =>
  `color-mix(in oklab, ${color} ${share}%, ${into})`
const thin = (color: string, share: number) => mix(color, share, 'transparent')

/** A picture that repeats. */
const tile = (wide: number, tall: number, inside: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${wide}' height='${tall}'>${inside}</svg>`,
  ).replace(/'/g, '%27')}")`

const many = (count: number, one: (roll: (side: number) => number) => string) =>
  Array.from({ length: count }, (_, at) =>
    one((side) => dice(at * 17 + 3, side)),
  ).join('')

const round = (value: number) => Math.round(value * 10) / 10

const specks = (
  size: number,
  count: number,
  color: string,
  small: number,
  big: number,
) =>
  tile(
    size,
    size,
    many(count, (roll) => {
      const r = round(small + (big - small) * roll(3) ** 2)
      const [x, y] = [1, 2].map((side) =>
        Math.round(r + roll(side) * (size - 2 * r)),
      )
      return `<circle cx='${x}' cy='${y}' r='${r}' fill='${color}' opacity='${round(0.35 + roll(4) * 0.6)}'/>`
    }),
  )

export const BACKDROPS = {
  plain: { name: 'Nothing', where: 'and nothing else', layers: () => [] },
  dusk: {
    name: 'A sky',
    where: 'at dusk',
    layers: ({ ground, one, two }) => [
      {
        style: {
          background: `linear-gradient(${mix(one, 34, ground)}, ${mix(two, 16, ground)} 46%, ${ground} 88%)`,
        },
      },
    ],
  },
  squares: {
    name: 'Squared paper',
    where: 'on squared paper',
    layers: ({ ink }) => [
      {
        style: {
          backgroundImage: [
            `linear-gradient(${thin(ink, 22)} 1px, transparent 1px)`,
            `linear-gradient(90deg, ${thin(ink, 22)} 1px, transparent 1px)`,
            `linear-gradient(${thin(ink, 9)} 1px, transparent 1px)`,
            `linear-gradient(90deg, ${thin(ink, 9)} 1px, transparent 1px)`,
          ].join(', '),
          backgroundSize: '120px 120px, 120px 120px, 24px 24px, 24px 24px',
        },
      },
    ],
  },
  ruled: {
    name: 'A notebook',
    where: 'in a notebook',
    layers: ({ up, down }) => [
      {
        style: {
          background: `repeating-linear-gradient(transparent 0 31px, ${thin(up, 26)} 31px 32px)`,
        },
      },
      {
        style: {
          background: `linear-gradient(90deg, transparent 22px, ${thin(down, 55)} 22px 24px, transparent 24px)`,
        },
      },
    ],
  },
  dots: {
    name: 'Halftone',
    where: 'in a comic',
    layers: ({ ink }) => [
      {
        style: {
          backgroundImage: `radial-gradient(circle, ${ink} 24%, transparent 27%)`,
          backgroundSize: '14px 14px',
          maskImage: 'linear-gradient(20deg, #000, transparent 58%)',
          opacity: 0.2,
        },
      },
    ],
  },
  stripes: {
    name: 'Stripes',
    where: 'on stripes',
    layers: ({ ink }) => [
      {
        style: {
          background: `repeating-linear-gradient(-45deg, ${thin(ink, 8)} 0 22px, transparent 22px 44px)`,
        },
      },
    ],
  },
  rays: {
    name: 'Rays',
    where: 'in the spotlight',
    layers: ({ ink }) => [
      {
        style: {
          background: `repeating-conic-gradient(from 3deg at 50% 62%, ${thin(ink, 9)} 0 9deg, transparent 9deg 18deg)`,
        },
      },
    ],
  },
  cloth: {
    name: 'A tablecloth',
    where: 'on a tablecloth',
    layers: ({ one }) => [
      {
        style: {
          backgroundImage: [
            `linear-gradient(90deg, ${thin(one, 17)} 50%, transparent 50%)`,
            `linear-gradient(${thin(one, 17)} 50%, transparent 50%)`,
          ].join(', '),
          backgroundSize: '64px 64px',
        },
      },
    ],
  },
  screen: {
    name: 'An old screen',
    where: 'on an old screen',
    layers: ({ ground, up }) => [
      {
        style: {
          background: `radial-gradient(ellipse at center, ${mix(up, 17, ground)}, ${ground} 72%)`,
        },
      },
      {
        style: {
          background: `repeating-linear-gradient(${thin('#000', 34)} 0 1px, transparent 1px 3px)`,
        },
      },
    ],
  },
  stars: {
    name: 'Stars',
    where: 'among the stars',
    layers: ({ ink }) => [
      {
        style: { backgroundImage: specks(420, 70, ink, 0.6, 1.6) },
        drift: { x: -420, seconds: 90 },
      },
      {
        style: { backgroundImage: specks(560, 24, ink, 1, 2.8) },
        drift: { x: -560, seconds: 60 },
      },
    ],
  },
  snow: {
    name: 'Snow',
    where: 'in the snow',
    layers: ({ ground, ink }) => {
      // White on white is no snow.
      const flake =
        contrast('#ffffff', ground) > 1.7 ? '#ffffff' : blend(ground, ink, 0.4)
      return [
        {
          style: { backgroundImage: specks(320, 40, flake, 1, 2.6) },
          drift: { x: 0, y: 320, seconds: 22 },
        },
        {
          style: { backgroundImage: specks(460, 30, flake, 2, 5) },
          drift: { x: -460, y: 460, seconds: 19 },
        },
      ]
    },
  },
  bubbles: {
    name: 'Bubbles',
    where: 'under water',
    layers: ({ ground, ink }) => [
      {
        style: {
          background: `linear-gradient(${mix(ink, 20, ground)}, ${ground} 80%)`,
        },
      },
      {
        style: {
          backgroundImage: tile(
            480,
            480,
            many(20, (roll) => {
              const r = round(3 + roll(3) ** 2 * 15)
              const [x, y] = [1, 2].map((side) =>
                Math.round(20 + roll(side) * 440),
              )
              return `<circle cx='${x}' cy='${y}' r='${r}' fill='${ink}' fill-opacity='.05' stroke='${ink}' stroke-opacity='.4'/><circle cx='${round(x - r / 3)}' cy='${round(y - r / 3)}' r='${round(r / 6)}' fill='${ink}' opacity='.7'/>`
            }),
          ),
        },
        drift: { y: -480, seconds: 26 },
      },
    ],
  },
  confetti: {
    name: 'Confetti',
    where: 'at a party',
    layers: ({ up, down, one, two }) => [
      {
        style: {
          backgroundImage: tile(
            440,
            440,
            many(44, (roll) => {
              const [x, y] = [1, 2].map((side) =>
                Math.round(10 + roll(side) * 420),
              )
              const color = [up, down, one, two][Math.floor(roll(3) * 4)]
              return `<rect x='${x}' y='${y}' width='${round(4 + roll(4) * 5)}' height='${round(8 + roll(5) * 6)}' rx='1' fill='${color}' transform='rotate(${Math.round(roll(6) * 180)} ${x} ${y})'/>`
            }),
          ),
        },
        drift: { y: 440, seconds: 24 },
      },
    ],
  },
  code: {
    name: 'Falling code',
    where: 'in falling code',
    layers: ({ up }) => [
      {
        style: {
          backgroundImage: tile(
            360,
            480,
            Array.from({ length: 18 }, (_, column) => {
              const long = 5 + Math.floor(dice(column, 1) * 13)
              const start = Math.floor(dice(column, 2) * 24)
              return Array.from({ length: long }, (__, at) => {
                const y = ((start + at) % 24) * 20 + 16
                const letter = Math.floor(dice(column * 31 + at, 3) * 36)
                return `<text x='${column * 20 + 3}' y='${y}' opacity='${round(0.06 + (at / long) * 0.4)}'>${letter.toString(36)}</text>`
              }).join('')
            }).join(''),
          ).replace(
            '%3E',
            encodeURIComponent(
              ` font-family='monospace' font-size='15' fill='${up}'>`,
            ).replace(/'/g, '%27'),
          ),
        },
        drift: { y: 480, seconds: 30 },
      },
    ],
  },
  lights: {
    name: 'A nightclub',
    where: 'at a nightclub',
    layers: ({ up, down, one, two }) => [
      {
        style: {
          backgroundImage: [
            [up, '30% 14%'],
            [down, '70% 36%'],
            [one, '30% 62%'],
            [two, '70% 86%'],
          ]
            .map(
              ([color, at]) =>
                `radial-gradient(circle at ${at}, ${thin(color, 46)}, transparent 350px)`,
            )
            .join(', '),
          backgroundSize: '1200px 100%',
        },
        drift: { x: 1200, seconds: 48 },
      },
      {
        style: {
          backgroundImage: `radial-gradient(circle, ${thin('#fff', 34)} 0 3px, transparent 4px)`,
          backgroundSize: '90px 90px',
        },
        drift: { x: -90, y: 90, seconds: 12 },
      },
    ],
  },
  sunset: {
    name: 'A sunset',
    where: 'at sunset',
    layers: ({ ground, one, two, down }) => [
      {
        style: {
          background: `linear-gradient(${ground} 18%, ${mix(down, 34, ground)} 71.8%, ${mix(ground, 88, '#000')} 72%)`,
        },
      },
      {
        style: {
          backgroundImage: `linear-gradient(${two}, ${down})`,
          maskImage: [
            'radial-gradient(circle at 50% 72%, #000 min(30cqh, 210px), transparent calc(min(30cqh, 210px) + 1px))',
            'linear-gradient(#000 72%, transparent 72%)',
            'repeating-linear-gradient(#000 0 13px, transparent 13px 18px)',
          ].join(', '),
          maskComposite: 'intersect',
          opacity: 0.6,
        },
      },
      {
        style: {
          top: '72%',
          backgroundImage: [
            `linear-gradient(${thin(one, 70)} 2px, transparent 2px)`,
            `linear-gradient(90deg, ${thin(one, 70)} 2px, transparent 2px)`,
          ].join(', '),
          backgroundSize: '100px 60px',
          backgroundPosition: '50% 0',
          transform: 'perspective(260px) rotateX(58deg) scale(2.4)',
          transformOrigin: 'top',
        },
      },
    ],
  },
} satisfies Record<string, Backdrop>

interface Backdrop {
  name: string
  /** In the name of a look that somebody made: "Beads in the snow". */
  where: string
  layers: (tints: Tints) => ReadonlyArray<Layer>
}

export type BackdropName = keyof typeof BACKDROPS

export const backdropOf = (name: BackdropName): Backdrop => BACKDROPS[name]
