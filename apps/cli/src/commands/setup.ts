// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `pairlens setup`: the CLI's "Before you trade".
 *
 * Asks the same two things as the terminal's gate, in the same order: the
 * country you trade from (no "prefer not to say", because an empty country
 * switches every venue's location rules off), then each acknowledgment, one
 * at a time. Any answer but yes stops it and saves nothing, the same way
 * closing the terminal's sheet leaves the profile as it was.
 *
 * Then one of its own: may live orders leave this machine, and up to how much.
 * Off unless somebody says yes. `setup --live` asks only that.
 *
 * It takes answers from a keyboard and not from a pipe. The acknowledgments
 * are a person's word, and `yes | pairlens setup` is not. A program can still
 * pretend to be a terminal or write the file itself, so this keeps an agent
 * from saying yes on the way to something else. It is not a lock.
 */

import { createInterface } from 'node:readline'
import {
  LEGAL_ACKNOWLEDGMENTS_EN,
  LEGAL_TERMS_URL,
  LEGAL_VERSION,
} from '@pairlens/shared/legal-acknowledgments'
import {
  cliConfigPath,
  cliReadiness,
  countryNameOf,
  readCliSetup,
  writeCliSetup,
} from '../cli-config'
import { spentToday, tallyPath } from '../live-tally'
import { CliError } from '../output'
import type { LiveLimits } from '../cli-config'

type Io = {
  /** Next line of input, or null once input has ended. */
  readLine: () => Promise<string | null>
  write: (text: string) => void
}

const YES = new Set(['y', 'yes'])

/** Asked of nobody who is not there: the input ended before the answer. */
class InputEnded extends Error {}

async function answerTo(io: Io, question: string): Promise<string> {
  io.write(question)
  const line = await io.readLine()
  if (line == null) throw new InputEnded()
  return line.trim()
}

/** "$1,500.50" and "1500.5" are the same amount. Null when it is none. */
function readDollars(text: string): number | null {
  const plain = text.replace(/^\$/, '').replaceAll(',', '')
  const amount = Number(plain)
  return /^\d+(\.\d+)?$/.test(plain) && amount > 0 ? amount : null
}

async function askDollars(
  io: Io,
  question: string,
  least: number,
): Promise<number> {
  for (;;) {
    const amount = readDollars(await answerTo(io, question))
    if (amount !== null && amount >= least) return amount
    io.write(
      least > 0
        ? `An amount of at least $${least}, please.\n`
        : 'An amount in US dollars, please, such as 50.\n',
    )
  }
}

/** Live orders on or off, and how much. Undefined is off. */
async function askLive(io: Io): Promise<LiveLimits | undefined> {
  io.write(
    'Live orders spend real money, and this tool sends them without asking again.\n' +
      'Whatever can run it can send one: a script, or an AI agent you give it to.\n',
  )
  const wanted = await answerTo(
    io,
    'Allow live orders from this machine? (y/N): ',
  )
  if (!YES.has(wanted.toLowerCase())) return undefined
  const maxOrderUsd = await askDollars(
    io,
    'Most for one live order, in US dollars: ',
    0,
  )
  const maxDayUsd = await askDollars(
    io,
    'Most for all live orders in 24 hours, in US dollars: ',
    maxOrderUsd,
  )
  return { maxOrderUsd, maxDayUsd }
}

const liveInWords = (live: LiveLimits | undefined) =>
  live
    ? `Live orders are on: up to $${live.maxOrderUsd} each and $${live.maxDayUsd} in 24 hours.`
    : 'Live orders are off.'

/** `setup --live`: the last question alone, on a machine that is set up. */
export async function runLiveSetup(
  io: Io,
  path = cliConfigPath(),
): Promise<number> {
  const record = readCliSetup(path)
  if (!cliReadiness(record).ready) {
    io.write('Run `pairlens setup` first. It ends with this question.\n')
    return 1
  }
  try {
    const { live: _before, ...rest } = record
    const live = await askLive(io)
    writeCliSetup({ ...rest, ...(live ? { live } : {}) }, path)
    io.write(`\nSaved to ${path}. ${liveInWords(live)}\n`)
    return 0
  } catch (error) {
    if (!(error instanceof InputEnded)) throw error
    io.write('\nInput ended. Nothing was changed.\n')
    return 1
  }
}

/**
 * The prompt flow, apart from the terminal it talks to. Returns the exit code.
 */
export async function runSetup(
  io: Io,
  options: { country?: string; path?: string; now?: () => Date } = {},
): Promise<number> {
  const path = options.path ?? cliConfigPath()
  const now = options.now ?? (() => new Date())
  const previous = readCliSetup(path)

  io.write(
    'Before you trade: confirm your country and the acknowledgments.\n' +
      'Market data commands never need this. Orders, paper included, do.\n\n',
  )

  let country: string | null = null
  if (options.country !== undefined) {
    if (countryNameOf(options.country) == null) {
      io.write(`"${options.country}" is not an ISO country code.\n`)
      return 1
    }
    country = options.country.trim().toUpperCase()
  }
  while (country == null) {
    const hint = previous.country ? ` [${previous.country}]` : ''
    io.write(`Country you trade from (ISO code, e.g. ES or US)${hint}: `)
    const line = await io.readLine()
    if (line == null) {
      io.write('\nInput ended. Nothing was saved.\n')
      return 1
    }
    const answer = line.trim() || previous.country || ''
    if (countryNameOf(answer) != null) {
      country = answer.toUpperCase()
    } else {
      io.write(
        answer
          ? `"${answer}" is not an ISO country code. Try again.\n`
          : 'A country is required to trade.\n',
      )
    }
  }
  io.write(`Country: ${countryNameOf(country)} (${country})\n\n`)

  io.write(`Terms & Conditions: ${LEGAL_TERMS_URL}\n`)
  io.write('Answer y to accept each one.\n\n')
  const total = LEGAL_ACKNOWLEDGMENTS_EN.length
  for (let i = 0; i < total; i++) {
    io.write(`[${i + 1}/${total}] ${LEGAL_ACKNOWLEDGMENTS_EN[i]}\n`)
    io.write('Accept? (y/N): ')
    const line = await io.readLine()
    if (line == null || !YES.has(line.trim().toLowerCase())) {
      io.write(
        `\n${line == null ? 'Input ended. ' : ''}Not accepted. Nothing was saved, and orders stay off.\n`,
      )
      return 1
    }
    io.write('\n')
  }

  let live: LiveLimits | undefined
  try {
    live = await askLive(io)
  } catch (error) {
    if (!(error instanceof InputEnded)) throw error
    io.write('\nInput ended. Nothing was saved.\n')
    return 1
  }

  writeCliSetup(
    {
      country,
      legal: { version: LEGAL_VERSION, at: now().toISOString() },
      ...(live ? { live } : {}),
    },
    path,
  )
  io.write(`\nSaved to ${path}. Paper orders are on. ${liveInWords(live)}\n`)
  return 0
}

/** `pairlens setup --status`: what is on file. */
export function setupStatus(path = cliConfigPath()) {
  const record = readCliSetup(path)
  const readiness = cliReadiness(record)
  return {
    ready: readiness.ready,
    country: readiness.country,
    acknowledgments: readiness.legalAccepted
      ? { version: record.legal?.version, acceptedAt: record.legal?.at }
      : null,
    live: record.live
      ? { ...record.live, spentUsd: spentToday(tallyPath(path)) }
      : null,
    path,
  }
}

/** Asks its questions and answers with the exit code. */
export async function setup(args: {
  country?: string
  live: boolean
}): Promise<number> {
  if (process.stdin.isTTY !== true) {
    throw new CliError(
      'setup-required',
      'Setup is for a person at a keyboard, and this input is not one. Run `pairlens setup` in a terminal of your own.',
    )
  }
  const rl = createInterface({ input: process.stdin, terminal: false })
  const lines = rl[Symbol.asyncIterator]()
  const io: Io = {
    readLine: async () => {
      const next = await lines.next()
      return next.done ? null : String(next.value)
    },
    write: (text) => process.stdout.write(text),
  }
  const code = args.live
    ? await runLiveSetup(io)
    : await runSetup(io, { country: args.country })
  rl.close()
  return code
}
