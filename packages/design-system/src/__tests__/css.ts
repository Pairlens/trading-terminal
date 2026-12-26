// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Just enough CSS to test the stylesheets as they ship. The CSS is the source
 * of truth, so the tests read it instead of a second copy of the values.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

export const STYLES = path.join(import.meta.dir, '..', 'styles')

export type Vars = Record<string, string>

export function read(file: string): string {
  return readFileSync(path.join(STYLES, file), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )
}

/** Every stylesheet in the package, relative to `styles/`. */
export function stylesheets(): Array<string> {
  return readdirSync(STYLES, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.css'),
  )
}

/** The custom properties a file sets on `selector`, outside any at-rule. Later
 * rules win, as in a browser. */
export function varsOn(file: string, selector: string): Vars {
  const vars: Vars = {}
  let depth = 0
  let head = ''
  let body = ''
  for (const char of read(file)) {
    if (char === '{') {
      depth += 1
      if (depth === 1) body = ''
    } else if (char === '}') {
      depth -= 1
      if (depth > 0) continue
      const selectors = head.split(',').map((part) => part.trim())
      if (selectors.includes(selector)) {
        for (const [, name, value] of body.matchAll(
          /(--[\w-]+)\s*:\s*([^;]+);/g,
        )) {
          vars[name] = value.replace(/\s+/g, ' ').trim()
        }
      }
      head = ''
    } else if (depth === 0) {
      head = char === ';' ? '' : head + char
    } else {
      body += char
    }
  }
  return vars
}

export type Oklab = [number, number, number]

function hexToOklab(hex: string): Oklab {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function polar([l, a, b]: Oklab): [number, number, number] {
  return [l, Math.hypot(a, b), Math.atan2(b, a)]
}

function luminance([l, a, b]: Oklab): number {
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clip = (value: number) => Math.min(1, Math.max(0, value))
  return (
    0.2126 * clip(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S) +
    0.7152 * clip(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S) +
    0.0722 * clip(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)
  )
}

/** WCAG contrast, 1 to 21. */
export function contrast(a: Oklab, b: Oklab): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

/** Distance in OKLab times 100, where equal steps look about equally
 * different. */
export function distance(a: Oklab, b: Oklab): number {
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/** Splits on commas, or spaces, that are not inside parentheses. */
function split(text: string, separator: ',' | ' '): Array<string> {
  const parts = ['']
  let depth = 0
  for (const char of text) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === separator && depth === 0) parts.push('')
    else parts[parts.length - 1] += char
  }
  return parts.map((part) => part.trim()).filter(Boolean)
}

/** `min(l, 0.5)`, `max(c, 0.1)`, a bare channel or a number. */
function channel(expression: string, own: number): number {
  const call = /^(min|max)\([lch], ([\d.]+)\)$/.exec(expression)
  if (call) return Math[call[1] as 'min' | 'max'](own, Number(call[2]))
  return /^[lch]$/.test(expression) ? own : Number(expression)
}

/** Works a colour out the way a browser would, for the forms the tokens and the
 * bundled themes use. Throws on anything else, so a new form cannot slip
 * through untested. */
export function colour(value: string, vars: Vars): Oklab {
  const text = value.trim()
  if (/^#[\da-f]{6}$/i.test(text)) return hexToOklab(text)

  const call = /^([\w-]+)\((.*)\)$/s.exec(text)
  if (!call) throw new Error(`cannot read the colour "${text}"`)
  const [, name, inner] = call

  if (name === 'var') {
    const [property, ...fallback] = split(inner, ',')
    const next = vars[property] ?? fallback.join(', ')
    if (!next) throw new Error(`${property} is not set`)
    return colour(next, vars)
  }
  if (name === 'color-mix') {
    const [space, first, second] = split(inner, ',')
    const share = /^(.*) ([\d.]+)%$/.exec(first)
    if (space !== 'in oklab' || !share) throw new Error(`cannot mix "${text}"`)
    const a = colour(share[1], vars)
    const b = colour(second, vars)
    const p = Number(share[2]) / 100
    return [0, 1, 2].map((i) => a[i] * p + b[i] * (1 - p)) as Oklab
  }
  if (name === 'oklch') {
    const parts = split(inner, ' ')
    if (parts[0] === 'from') {
      const [l, c, h] = polar(colour(parts[1], vars))
      const light = channel(parts[2], l)
      const chroma = channel(parts[3], c)
      return [light, chroma * Math.cos(h), chroma * Math.sin(h)]
    }
    const [l, c, h] = parts.map(Number)
    const hue = ((h || 0) * Math.PI) / 180
    return [l, c * Math.cos(hue), c * Math.sin(hue)]
  }
  throw new Error(`cannot read the colour "${text}"`)
}
