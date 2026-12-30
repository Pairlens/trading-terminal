// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The programs to paste. That they are right TypeScript is for `astro check`.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'bun:test'

const folder = join(import.meta.dir, '../examples')
const read = (path: string) => readFileSync(join(folder, path), 'utf8')
const shown = (name: string) => read(name).replace(/^(\/\/.*\n)*\s*/, '')

test('live prices take six lines', () => {
  const lines = shown('prices.ts')
    .split('\n')
    .filter((line) => line.trim())
  expect(lines).toHaveLength(6)
  expect(read('../../../pages/connectors.astro')).toContain(
    'Live prices in six&nbsp;lines.',
  )
})

test('each has its place on the page', () => {
  const list = read('../examples.ts')
  for (const name of readdirSync(folder))
    expect(list).toContain(`'./examples/${name}?raw'`)
})

test('no line runs out of its box', () => {
  for (const name of readdirSync(folder))
    for (const line of shown(name).split('\n'))
      expect(line.length).toBeLessThan(74)
})

test('an order is on paper', () => {
  expect(shown('order.ts')).toContain("mode: 'paper'")
  expect(shown('order.ts')).toContain('paper: true')
})
