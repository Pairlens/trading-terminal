// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Fetches the files that `codeOf` writes down. On its own, because only Vite
// knows how to hand over the text of a file.
import { codeOf } from './code'
import type { Costume } from './costumes'

const FILES = import.meta.glob<string>('./brushes/*.ts', {
  query: '?raw',
  import: 'default',
})

/** Fetches the brush, which nobody needs who does not copy it. */
export async function copyOf(wears: Costume): Promise<string> {
  const [paint, brush] = await Promise.all([
    import('./paint.ts?raw'),
    FILES[`./brushes/${wears.brush}.ts`](),
  ])
  return codeOf(wears, { paint: paint.default, brush })
}
