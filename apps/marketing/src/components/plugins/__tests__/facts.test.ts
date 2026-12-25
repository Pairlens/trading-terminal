// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { PLUGINS } from '../catalog'
import { FACTS } from '../facts'

const MARKETING = join(import.meta.dir, '..', '..', '..', '..')

// In a process of its own: the script loads the terminal, where `@/` means
// other files.
test('facts.json says what the code says', () => {
  const { stderr, exitCode } = Bun.spawnSync(
    [process.execPath, '../../scripts/plugin-facts.ts', '--check'],
    { cwd: MARKETING },
  )
  expect([exitCode, stderr.toString().trim()]).toEqual([0, ''])
})

test('there are facts about every plugin', () => {
  expect(PLUGINS.filter(({ id }) => !(id in FACTS))).toEqual([])
})
