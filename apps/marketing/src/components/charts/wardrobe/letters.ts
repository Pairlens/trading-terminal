// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The letters a look can be written in. The first four are on every page of the
// site; the others are fetched when somebody opens the section.
export const LETTERS = {
  text: {
    name: 'Clean',
    family: "'Hanken Grotesk Variable', system-ui, sans-serif",
    from: '@fontsource-variable/hanken-grotesk',
    title: [1, -0.04],
  },
  display: {
    name: 'Loud',
    family: "'Space Grotesk Variable', system-ui, sans-serif",
    from: '@fontsource-variable/space-grotesk',
    title: [1, -0.06],
  },
  mono: {
    name: 'Typewriter',
    family: "'JetBrains Mono Variable', ui-monospace, monospace",
    from: '@fontsource-variable/jetbrains-mono',
    title: [0.78, -0.08],
  },
  serif: {
    name: 'Newspaper',
    family: "Georgia, 'Times New Roman', serif",
    title: [1.04, -0.03],
  },
  hand: {
    name: 'By hand',
    family: "'Caveat Variable', 'Comic Sans MS', cursive",
    from: '@fontsource-variable/caveat',
    size: 1.36,
    title: [1.2, 0],
  },
  comic: {
    name: 'Comic',
    family: "'Bangers', Impact, sans-serif",
    from: '@fontsource/bangers',
    size: 1.12,
    single: true,
    title: [1.1, 0.005],
  },
  western: {
    name: 'Western',
    family: "'Rye', Rockwell, serif",
    from: '@fontsource/rye',
    size: 0.92,
    single: true,
    title: [0.84, -0.02],
  },
  future: {
    name: 'The future',
    family: "'Audiowide', 'Trebuchet MS', sans-serif",
    from: '@fontsource/audiowide',
    size: 0.9,
    single: true,
    title: [0.84, -0.04],
  },
  pixel: {
    name: 'Arcade',
    family: "'Press Start 2P', monospace",
    from: '@fontsource/press-start-2p',
    size: 0.62,
    single: true,
    title: [0.43, -0.06],
  },
} satisfies Record<string, Letters>

interface Letters {
  name: string
  family: string
  /** Where they are published. Newspapers use what is on the computer. */
  from?: string
  /** Next to letters of the page's own size, so all of them look as big. */
  size?: number
  /** The same for the headline of the section, which has to be as wide in all
   * of them, and how far apart the letters stand there. */
  title: readonly [size: number, track: number]
  /** Comes in one weight only. */
  single?: boolean
}

export type LettersName = keyof typeof LETTERS

export const lettersOf = (name: LettersName): Letters => LETTERS[name]

/** Fetches the letters that are not on the page yet. A canvas does not ask for
 * them by itself, so the chart is painted again once they are here. */
export const fetchLetters = (name: LettersName) =>
  document.fonts.load(`16px ${LETTERS[name].family}`, 'BTC 0123456789')
