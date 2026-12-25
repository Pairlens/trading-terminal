// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Does the published app open? Runs a launch script, once more when it says no,
 * and leaves the report the nightly run collects.
 *
 *   bun scripts/nightly/opens.ts <part> <folder> -- <launch script> <args>...
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Report } from './report'

const [part, folder, separator, ...launch] = process.argv.slice(2)
if (!part || !folder || separator !== '--' || launch.length === 0) {
  throw new Error('usage: opens.ts <part> <folder> -- <launch script>...')
}
mkdirSync(folder, { recursive: true })

let opened = false
for (let attempt = 0; attempt < 2 && !opened; attempt++) {
  const run = Bun.spawn(launch, { stdout: 'inherit', stderr: 'inherit' })
  const code = await run.exited
  // 1 is the app that did not open. Anything else is the check that broke, and
  // without a report the run says "did not finish".
  if (code > 1) throw new Error(`the launch script ended with ${code}`)
  opened = code === 0
}

const report: Report = {
  part,
  checked: 1,
  failed: opened
    ? []
    : [{ name: `${part}: the version people download does not open` }],
}
writeFileSync(join(folder, `${part}.json`), JSON.stringify(report, null, 2))
if (!opened && process.env.PAIRLENS_NIGHTLY_REHEARSAL !== '1') {
  process.exitCode = 1
}
