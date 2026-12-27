// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A live price changes all the time, so an animation on one never ends. The
 * graphics card can move a layer and fade it by itself; anything else (a
 * colour, a background, a width) is laid out and painted again for each of
 * sixty frames a second. Fading the text of the prices alone took four fifths
 * of the time Discovery had.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Glob } from 'bun'
import { describe, expect, test } from 'bun:test'

const SRC = join(import.meta.dir, '../../..')
const STYLES = join(SRC, '../../../packages/ui/src/styles.css')

const LIVE = /\busePriceTick\b|\btick-cell\b|<DepthBar\b/

const files = [...new Glob('**/*.tsx').scanSync(SRC)]
  .filter((path) => !path.includes('__tests__'))
  .map((path) => ({ path, source: readFileSync(join(SRC, path), 'utf8') }))
  .filter(({ source }) => LIVE.test(source))

describe('live prices', () => {
  test('the panels that draw them are found', () => {
    expect(files.length).toBeGreaterThan(5)
  })

  // A hover may fade: it answers the pointer, not the market, and it says so
  // with Tailwind's own short default. A duration is what a tick was given. A
  // section that folds open (`grid-template-rows`) waits for a press too.
  test('no colour, width or background of one is given a duration', () => {
    const slow = files.flatMap(({ path, source }) =>
      source
        .split('\n')
        .filter((line) =>
          /transition-(?:colors|all|\[(?!transform|opacity|grid-template-rows)[^\]]*\])[^'"`]*duration-/.test(
            line,
          ),
        )
        .map((line) => `${path}: ${line.trim()}`),
    )
    expect(slow).toEqual([])
  })

  test('their keyframes only move and fade', () => {
    const css = readFileSync(STYLES, 'utf8')
    for (const name of ['tick-flash', 'spark-ring']) {
      const start = css.indexOf(`@keyframes ${name} {`)
      expect(start).toBeGreaterThan(-1)
      const body = css.slice(start, css.indexOf('\n}\n', start))
      const animated = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1])
      expect(
        animated.filter((name) => name !== 'opacity' && name !== 'transform'),
      ).toEqual([])
    }
  })
})
