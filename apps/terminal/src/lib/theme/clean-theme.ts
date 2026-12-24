// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a theme may set, and nothing else.
 *
 * A theme is a list of CSS variables plus two chart palettes, and a plugin
 * hands it over at run time. This is where that answer is held to its type: a
 * variable has a `--name`, and its value is a colour, a length, a number, a
 * font stack or another variable. Everything the bundled themes use passes
 * unchanged. A value that is anything else is left out, so the token keeps the
 * default it had, and the theme author gets one line in the console.
 *
 * A leaf, like `apply-theme.ts`: no provider, no plugin manager, no React.
 */
import type {
  ThemeChartPalette,
  ThemeDefinition,
  ThemeVariableMap,
} from '@pairlens/plugins/themes'

const VARIABLE_NAME = /^--[a-z0-9_-]{1,64}$/i

/** The longest value in a bundled theme is a font stack of 73 characters. */
const MAX_VALUE_LENGTH = 200

/** Letters, digits and the punctuation a single value is written with. */
const VALUE_CHARACTERS = /^[\p{L}\p{N} #%.,()'"/+*_-]+$/u

const QUOTED = /'[^']*'|"[^"]*"/g

const FUNCTION_CALL = /([\p{L}\p{N}_-]*)\(/gu

const VALUE_FUNCTIONS: ReadonlySet<string> = new Set([
  '', // a plain group, inside calc()
  'calc',
  'clamp',
  'color',
  'color-mix',
  'hsl',
  'hsla',
  'hwb',
  'lab',
  'lch',
  'max',
  'min',
  'oklab',
  'oklch',
  'rgb',
  'rgba',
  'var',
])

const CHART_KEYS = [
  'background',
  'upCandle',
  'downCandle',
  'crosshair',
  'grid',
  'axisText',
  'axisBackground',
  'hudBg',
  'hudText',
  'volumeUp',
  'volumeDown',
] as const satisfies ReadonlyArray<keyof ThemeChartPalette>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBalanced(text: string): boolean {
  let depth = 0
  for (const character of text) {
    if (character === '(') depth += 1
    if (character === ')') depth -= 1
    if (depth < 0) return false
  }
  return depth === 0
}

/** Whether `value` is one plain CSS value a theme may give a variable. */
export function isThemeValue(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (value.length > MAX_VALUE_LENGTH || !VALUE_CHARACTERS.test(value)) {
    return false
  }
  if (value.trim() === '' || value.includes('/*')) return false

  // Font names are quoted. What is left once they are out has to be whole.
  const bare = value.replace(QUOTED, ' ')
  if (/['"]/.test(bare) || !isBalanced(bare)) return false
  for (const [, name] of bare.matchAll(FUNCTION_CALL)) {
    if (!VALUE_FUNCTIONS.has(name.toLowerCase())) return false
  }
  return true
}

/** The entries of `input` that are theme variables, in their own order. */
export function cleanVariables(
  input: unknown,
  onDropped?: (name: string) => void,
): ThemeVariableMap {
  const kept: ThemeVariableMap = {}
  if (!isRecord(input)) return kept
  for (const [name, value] of Object.entries(input)) {
    if (VARIABLE_NAME.test(name) && isThemeValue(value)) kept[name] = value
    else onDropped?.(name)
  }
  return kept
}

function cleanPalette(
  input: unknown,
  onDropped: (name: string) => void,
): ThemeChartPalette | undefined {
  if (!isRecord(input)) return undefined
  const kept: ThemeChartPalette = {}
  for (const key of CHART_KEYS) {
    const value = input[key]
    if (value === undefined) continue
    if (isThemeValue(value)) kept[key] = value
    else onDropped(key)
  }
  return kept
}

const reported = new Set<string>()

/**
 * A plugin's answer to `theme:override`, as a theme. `null` when it did not
 * answer with one at all.
 */
export function cleanTheme(
  pluginId: string,
  answer: unknown,
): ThemeDefinition | null {
  if (!isRecord(answer)) return null

  const dropped: Array<string> = []
  const note = (where: string) => (name: string) => {
    dropped.push(`${where} ${name.slice(0, 64)}`)
  }
  const theme: ThemeDefinition = {
    id: pluginId,
    name: typeof answer['name'] === 'string' ? answer['name'] : pluginId,
    light: cleanVariables(answer['light'], note('light')),
    dark: cleanVariables(answer['dark'], note('dark')),
    chart: cleanPalette(answer['chart'], note('chart')),
    chartLight: cleanPalette(answer['chartLight'], note('chartLight')),
  }

  // Once per plugin: a theme is read again on every plugin change.
  if (dropped.length > 0 && !reported.has(pluginId)) {
    reported.add(pluginId)
    console.warn(
      `Theme "${pluginId}": ${dropped.length} value(s) left out, because a theme sets CSS variables to colours, sizes and fonts only: ${dropped.slice(0, 10).join(', ')}`,
    )
  }
  return theme
}
