// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The 18 themes: their buttons, their candles and the colour the section takes.
// The two photos of each are in `public/themes`, taken of the real terminal.

export interface Look {
  ground: string
  up: string
  down: string
  text: string
}

export interface Theme {
  id: string
  name: string
  /** Its main colour, which the section wears while the theme is on. */
  main: string
  dark: Look
  light: Look
}

const look = (
  ground: string,
  up: string,
  down: string,
  text: string,
): Look => ({
  ground,
  up,
  down,
  text,
})

export const THEMES: ReadonlyArray<Theme> = [
  {
    id: 'pairlens',
    name: 'Pairlens',
    main: '#6191ff',
    dark: look('#111111', '#22c55e', '#ef4444', '#e4e4e7'),
    light: look('#fafafa', '#0b8c40', '#c8252d', '#090909'),
  },
  {
    id: 'zen-trading',
    name: 'Zen Trading',
    main: '#d1cfc0',
    dark: look('#0d0d0d', '#40c786', '#e94f55', '#e8e3da'),
    light: look('#e9e4d8', '#427751', '#ae3f27', '#1e1e1e'),
  },
  {
    id: 'cyberpunk-neon',
    name: 'Cyberpunk Neon',
    main: '#00d2d5',
    dark: look('#1a1028', '#00e5ff', '#ff2d7b', '#c4efff'),
    light: look('#e1e3f2', '#00818c', '#cf0063', '#161423'),
  },
  {
    id: 'earth-tones',
    name: 'Earth Tones',
    main: '#53a367',
    dark: look('#2a2318', '#5a9e6f', '#c45d3e', '#d4c8a8'),
    light: look('#e6eee4', '#35724a', '#a44428', '#2a1f19'),
  },
  {
    id: 'terminal-classic',
    name: 'Terminal Classic',
    main: '#488acb',
    dark: look('#1e222d', '#26a69a', '#ef5350', '#d1d4dc'),
    light: look('#f3f5f8', '#16867c', '#c3232b', '#1c2229'),
  },
  {
    id: 'crypto-gold',
    name: 'Crypto Gold',
    main: '#e1a035',
    dark: look('#1c1810', '#d4a437', '#c0392b', '#e8d8a0'),
    light: look('#f5ede4', '#a87800', '#a61d1d', '#221811'),
  },
  {
    id: 'arctic-blue',
    name: 'Arctic Blue',
    main: '#0099e6',
    dark: look('#141c28', '#2196f3', '#ff7043', '#b8d4f0'),
    light: look('#f0f6f9', '#126fb8', '#c64912', '#0a1820'),
  },
  {
    id: 'infrared',
    name: 'Infrared',
    main: '#ef4b67',
    dark: look('#1a1214', '#e8e8e8', '#e53935', '#e0c8c8'),
    light: look('#f9f3f4', '#493437', '#c32424', '#1a0e0f'),
  },
  {
    id: 'emerald-matrix',
    name: 'Emerald Matrix',
    main: '#00b575',
    dark: look('#101c16', '#00c853', '#ff5252', '#a8e0b8'),
    light: look('#ecf4ee', '#00893d', '#c41f29', '#091a11'),
  },
  {
    id: 'royal-violet',
    name: 'Royal Violet',
    main: '#a27dfa',
    dark: look('#16101e', '#b388ff', '#ff6e80', '#d8c8f0'),
    light: look('#f3f0f9', '#7739cf', '#cf1846', '#171322'),
  },
  {
    id: 'midnight-ember',
    name: 'Midnight Ember',
    main: '#e67339',
    dark: look('#1e1610', '#e8873a', '#8a9aaa', '#e8d8c0'),
    light: look('#f4ede8', '#b25e13', '#526678', '#221812'),
  },
  {
    id: 'sakura-bloom',
    name: 'Sakura Bloom',
    main: '#dd84af',
    dark: look('#1e1418', '#f298b0', '#7a8a9a', '#f0d8e0'),
    light: look('#faf3f6', '#b93f67', '#51667a', '#291e24'),
  },
  {
    id: 'electric-lime',
    name: 'Electric Lime',
    main: '#6aca00',
    dark: look('#111111', '#84cc16', '#ef4444', '#d9f99d'),
    light: look('#f8f8f8', '#578c00', '#c8252d', '#0b0b0b'),
  },
  {
    id: 'burnt-orange',
    name: 'Burnt Orange',
    main: '#ef6c22',
    dark: look('#1a1410', '#ff6600', '#6366f1', '#fed7aa'),
    light: look('#f7f5f2', '#bd4d00', '#4842cf', '#15100e'),
  },
  {
    id: 'night-city',
    name: 'Night City',
    main: '#fdd506',
    dark: look('#0f111a', '#fcee09', '#e11d48', '#fcee09'),
    light: look('#eae8e2', '#927c00', '#c0163b', '#13110d'),
  },
  {
    id: 'eye-comfort',
    name: 'Eye Comfort',
    main: '#5d9f83',
    dark: look('#2a2520', '#4ade80', '#f87171', '#d4c8b8'),
    light: look('#eeebe4', '#3c7055', '#aa4140', '#2c2824'),
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    main: '#88b4ff',
    dark: look('#000000', '#00cc00', '#ff0000', '#ffffff'),
    light: look('#ffffff', '#006b1f', '#c40000', '#000000'),
  },
  {
    id: 'boomerg',
    name: 'Boomerg',
    main: '#fc9417',
    dark: look('#000000', '#28c93f', '#f5333f', '#ffb454'),
    light: look('#f8f5ef', '#15892a', '#bf1e2b', '#1d140d'),
  },
]

export const themePhoto = (id: string, light: boolean): string =>
  `/themes/${id}-${light ? 'light' : 'dark'}.webp`

/** The order they show themselves in: every one far from the one before. */
export const TOUR: ReadonlyArray<string> = [
  'cyberpunk-neon',
  'sakura-bloom',
  'burnt-orange',
  'arctic-blue',
  'crypto-gold',
  'royal-violet',
  'emerald-matrix',
  'infrared',
  'pairlens',
  'boomerg',
  'terminal-classic',
  'earth-tones',
  'high-contrast',
  'midnight-ember',
  'eye-comfort',
  'zen-trading',
  'night-city',
  'electric-lime',
]

const CANDLES = [
  { x: 12, top: 16, bottom: 38, y: 21, height: 12, side: 'down' },
  { x: 24, top: 12, bottom: 34, y: 16, height: 13, side: 'up' },
  { x: 36, top: 7, bottom: 28, y: 11, height: 11, side: 'up' },
] as const

/** A theme has no logo. Three candles in its own colours stand in for one. */
export function themeMark(colors: Look): string {
  const candles = CANDLES.map(
    ({ x, top, bottom, y, height, side }) =>
      `<path d='M${x} ${top}V${bottom}' stroke='${colors[side]}' stroke-width='2.4'/>` +
      `<rect x='${x - 4}' y='${y}' width='8' height='${height}' rx='1.5' fill='${colors[side]}'/>`,
  )
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' fill='${colors.ground}'/>${candles.join('')}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
