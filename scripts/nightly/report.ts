// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the nightly run says when it is over, and to whom.
 *
 *   bun scripts/nightly/report.ts <folder with the reports> <part>...
 *   bun scripts/nightly/report.ts --test-push
 *
 * Every part leaves `<part>.json` behind (`live.ts` and `opens.ts` write them).
 * A part that was started and left none did not finish, and that is a failure
 * too: a run that breaks before it checks anything must not read as a quiet
 * night.
 *
 * Writes `summary.md` for the issue and the run page, sends one push when
 * something is wrong, and exits 1 then. With PAIRLENS_NIGHTLY_REHEARSAL=1, on a
 * pull request that changes the run itself, it only prints, and exits 1 when a
 * part did not finish: that is the run's own fault, an exchange that is down is
 * not.
 *
 * `--test-push` sends one message that says it is a test, to see it arrive.
 *
 * Env: ALERT_PUSH_URL (an ntfy topic; its name is the secret, never print it),
 * RUN_URL, GITHUB_STEP_SUMMARY.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type Failure = { name: string; why?: string }

export type Report = {
  part: string
  checked: number
  failed: Array<Failure>
}

export type Summary = {
  ok: boolean
  /** Every part ran to its end, whatever it found. */
  finished: boolean
  title: string
  lines: Array<string>
}

export function summarize(
  parts: Array<string>,
  reports: Array<Report>,
): Summary {
  const unfinished = parts.flatMap((part): Array<Failure> => {
    const report = reports.find((r) => r.part === part)
    if (!report) return [{ name: `${part}: did not finish` }]
    // Green because nothing was asked is not green.
    return report.checked === 0 ? [{ name: `${part}: checked nothing` }] : []
  })
  const failed = reports.flatMap((report) => report.failed)
  const failures = [...unfinished, ...failed]
  const checked = reports.reduce((sum, report) => sum + report.checked, 0)
  const wrong = [
    failed.length > 0 && `${failed.length} of ${checked} checks failed`,
    unfinished.length > 0 &&
      `${unfinished.length} of ${parts.length} parts did not finish`,
  ].filter(Boolean)
  return {
    ok: failures.length === 0,
    finished: unfinished.length === 0,
    title: `Nightly run: ${
      wrong.length > 0 ? wrong.join(', ') : `all ${checked} checks passed`
    }`,
    lines: failures.map(({ name, why }) => (why ? `${name} (${why})` : name)),
  }
}

/** How many failures fit a phone's notification before it is cut. */
const PUSH_LINES = 6

export function pushText({ lines }: Summary): string {
  const shown = lines
    .slice(0, PUSH_LINES)
    .map((line) => (line.length > 140 ? `${line.slice(0, 137)}...` : line))
  const more = lines.length - shown.length
  return [...shown, ...(more > 0 ? [`and ${more} more`] : [])].join('\n')
}

/** Throws when it did not go out, and never says where it was going. */
export async function push(
  url: string,
  message: { title: string; tag: string; body: string; click?: string },
): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Title: `Pairlens: ${message.title}`,
      Tags: message.tag,
      ...(message.click ? { Click: message.click } : {}),
    },
    body: message.body,
    signal: AbortSignal.timeout(15_000),
    // fetch names the address in what it throws. The address is the secret.
  }).catch(() => null)
  if (!response?.ok) {
    throw new Error(
      `The push was not sent (${response?.status ?? 'no answer'})`,
    )
  }
  console.log('Push sent.')
}

async function testPush(): Promise<void> {
  const url = process.env.ALERT_PUSH_URL
  if (!url) throw new Error('No ALERT_PUSH_URL secret.')
  await push(url, {
    title: 'test of the nightly alert',
    tag: 'white_check_mark',
    body: 'Nothing is wrong. When the nightly run finds a problem, it arrives here.',
    click: process.env.RUN_URL,
  })
}

async function main(): Promise<void> {
  const [folder, ...parts] = process.argv.slice(2)
  if (folder === '--test-push') return testPush()
  if (!folder || parts.length === 0) {
    throw new Error('usage: report.ts <folder> <part>...')
  }
  const reports = parts.flatMap((part): Array<Report> => {
    const file = join(folder, `${part}.json`)
    return existsSync(file) ? [JSON.parse(readFileSync(file, 'utf8'))] : []
  })
  const summary = summarize(parts, reports)
  const text = [
    `**${summary.title}**`,
    '',
    ...summary.lines.map((line) => `- ${line}`),
    '',
    'This run talks to real exchanges, so a failure is a question and not yet',
    'a verdict: the exchange may be down or may have changed something. Every',
    'check that failed was asked again five minutes later before it got here.',
    '',
    process.env.RUN_URL ?? '',
  ].join('\n')
  console.log(text)
  // Not there when nothing ran at all, which is when it matters most.
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'summary.md'), text)
  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, text, { flag: 'a' })
  }
  if (process.env.PAIRLENS_NIGHTLY_REHEARSAL === '1') {
    if (!summary.finished) process.exitCode = 1
    return
  }
  if (summary.ok) return
  process.exitCode = 1
  const url = process.env.ALERT_PUSH_URL
  if (!url) {
    console.log('::warning::No ALERT_PUSH_URL secret, so nobody was told.')
    return
  }
  await push(url, {
    title: summary.title,
    tag: 'rotating_light',
    body: pushText(summary),
    click: process.env.RUN_URL,
  })
}

if (import.meta.main) await main()
