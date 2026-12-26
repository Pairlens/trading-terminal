// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { PLUGINS } from '../catalog'
import { FACTS } from '../facts'

const TERMINAL = join(import.meta.dir, '../../../../../terminal')

// In a process of its own, started in the terminal's folder: the script loads
// the terminal, where `@/` means other files, and Bun 1.3 reads what `@/`
// means from the folder it starts in.
test('facts.json says what the code says', () => {
  const { stderr, exitCode } = Bun.spawnSync(
    [process.execPath, '../../scripts/plugin-facts.ts', '--check'],
    { cwd: TERMINAL },
  )
  expect([exitCode, stderr.toString().trim()]).toEqual([0, ''])
})

test('there are facts about every plugin', () => {
  expect(PLUGINS.filter(({ id }) => !(id in FACTS))).toEqual([])
})
