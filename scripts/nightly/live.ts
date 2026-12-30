// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One part of the nightly run, with a second look.
 *
 *   bun scripts/nightly/live.ts exchanges out/
 *
 * The parts are ordinary test files that only do something when a variable is
 * set. What fails is asked again five minutes later, and only that: an exchange
 * that hiccups is not a reason to wake anybody, and a run that cries over
 * hiccups is one nobody reads.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Failure, Report } from './report'

const LIVE = 'packages/plugins/src/__tests__/live'

const PARTS: Record<string, { files: Array<string>; flag: string }> = {
  // Every exchange through our plugins: history, price, order book and candles.
  // This one and the next are not part of the night. The library looks at the
  // exchanges in its own repository. Run them by hand after taking a new version
  // of it.
  exchanges: {
    files: [`${LIVE}/live.test.ts`],
    flag: 'PAIRLENS_LIVE_CONNECTORS',
  },
  // Every exchange again, the way somebody clicks through pairs and timeframes.
  switching: {
    files: [`${LIVE}/reliability.test.ts`],
    flag: 'PAIRLENS_LIVE_CONNECTORS',
  },
  // On-chain charts, pools and swaps, memecoins and NFTs.
  sources: {
    files: [`${LIVE}/sources.test.ts`],
    flag: 'PAIRLENS_LIVE_CONNECTORS',
  },
  // What only prediction markets have: the event list, positions, settlement.
  predictions: {
    files: [`${LIVE}/predictions.test.ts`],
    flag: 'PAIRLENS_LIVE_TESTS',
  },
  // Charts in the desktop app itself, which has to be running. The workflow
  // starts it.
  desktop: {
    files: [`${LIVE}/desktop.test.ts`],
    flag: 'PAIRLENS_LIVE_DESKTOP',
  },
}

const SECOND_LOOK_AFTER = Number(
  process.env.PAIRLENS_SECOND_LOOK_MS ?? 5 * 60_000,
)

function unescapeXml(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function attribute(tag: string, name: string): string | undefined {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
  return found === undefined ? undefined : unescapeXml(found)
}

/** What ran and what failed, out of the file bun's junit reporter writes. */
export function readJunit(xml: string): {
  ran: Array<string>
  failed: Array<Failure>
} {
  const ran: Array<string> = []
  const failed: Array<Failure> = []
  for (const [, tag, closed, inside = ''] of xml.matchAll(
    /<testcase\b([^>]*?)(?:(\/)>|>([\s\S]*?)<\/testcase>)/g,
  )) {
    const name = attribute(tag, 'name') ?? 'a check without a name'
    if (!closed && inside.includes('<skipped')) continue
    ran.push(name)
    const failure = /<(?:failure|error)\b([^>]*)>/.exec(inside)?.[1]
    if (failure === undefined) continue
    // The message starts with the check's name and goes on with bun's own
    // "Expected / Received"; what is wrong stands between the two.
    const message = attribute(failure, 'message') ?? ''
    const why = message
      .split(/\n\s*\n|\nExpected:/)[0]
      .replace(`${name}: `, '')
      .replace(/\s+/g, ' ')
      .trim()
    failed.push(why ? { name, why } : { name })
  }
  return { ran, failed }
}

/** Matches exactly these checks, for `bun test -t`. */
export function onlyThese(names: Array<string>): string {
  return names
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')
}

async function look(
  part: (typeof PARTS)[string],
  outfile: string,
  names?: Array<string>,
) {
  rmSync(outfile, { force: true })
  const run = Bun.spawn(
    [
      process.execPath,
      'test',
      ...part.files,
      '--reporter=junit',
      `--reporter-outfile=${outfile}`,
      ...(names ? ['-t', onlyThese(names)] : []),
    ],
    {
      env: { ...process.env, [part.flag]: '1' },
      stdout: 'inherit',
      stderr: 'inherit',
    },
  )
  const code = await run.exited
  const xml = await Bun.file(outfile)
    .text()
    .catch(() => null)
  if (xml === null) throw new Error(`bun test ended with ${code} and no report`)
  const seen = readJunit(xml)
  // Something outside a check broke, an error thrown while loading for one.
  if (code !== 0 && seen.failed.length === 0) {
    seen.failed.push({
      name: `the checks themselves broke (bun test: ${code})`,
    })
  }
  return seen
}

async function main(): Promise<void> {
  const [name = '', folder = 'nightly-out'] = process.argv.slice(2)
  const part = PARTS[name]
  if (!part) {
    throw new Error(`usage: live.ts <${Object.keys(PARTS).join('|')}> [folder]`)
  }
  mkdirSync(folder, { recursive: true })
  const outfile = join(folder, `${name}.xml`)

  const first = await look(part, outfile)
  let failed = first.failed
  if (failed.length > 0) {
    console.log(
      `\n${failed.length} of ${first.ran.length} failed. Asking those again ` +
        `in ${Math.round(SECOND_LOOK_AFTER / 60_000)} minutes:\n` +
        failed.map((f) => `  ${f.name}`).join('\n') +
        '\n',
    )
    await Bun.sleep(SECOND_LOOK_AFTER)
    const known = failed.filter((f) => first.ran.includes(f.name))
    failed = (
      await look(
        part,
        outfile,
        known.length > 0 ? known.map((f) => f.name) : undefined,
      )
    ).failed
  }

  const report: Report = { part: name, checked: first.ran.length, failed }
  writeFileSync(join(folder, `${name}.json`), JSON.stringify(report, null, 2))
  console.log(
    failed.length === 0
      ? `\n${name}: all ${report.checked} checks passed`
      : `\n${name}: failed twice\n${failed.map((f) => `  ${f.name}: ${f.why ?? ''}`).join('\n')}`,
  )
  if (failed.length > 0 && process.env.PAIRLENS_NIGHTLY_REHEARSAL !== '1') {
    process.exitCode = 1
  }
}

if (import.meta.main) await main()
