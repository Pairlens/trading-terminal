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
 * Reads answers line by line from stdin, so it works typed or piped.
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

type Io = {
  /** Next line of input, or null once input has ended. */
  readLine: () => Promise<string | null>
  write: (text: string) => void
}

const YES = new Set(['y', 'yes'])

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

  writeCliSetup(
    { country, legal: { version: LEGAL_VERSION, at: now().toISOString() } },
    path,
  )
  io.write(`Saved to ${path}. Orders are on for this machine.\n`)
  return 0
}

/** `pairlens setup --status`: what is on file, as JSON. */
export function setupStatus(path = cliConfigPath()): string {
  const record = readCliSetup(path)
  const readiness = cliReadiness(record)
  return JSON.stringify(
    {
      ready: readiness.ready,
      country: readiness.country,
      acknowledgments: readiness.legalAccepted
        ? { version: record.legal?.version, acceptedAt: record.legal?.at }
        : null,
      path,
    },
    null,
    2,
  )
}

export async function setup(args: {
  country?: string
  status: boolean
}): Promise<void> {
  if (args.status) {
    console.log(setupStatus())
    process.exit(0)
  }

  const rl = createInterface({ input: process.stdin, terminal: false })
  const lines = rl[Symbol.asyncIterator]()
  const code = await runSetup(
    {
      readLine: async () => {
        const next = await lines.next()
        return next.done ? null : String(next.value)
      },
      write: (text) => process.stdout.write(text),
    },
    { country: args.country },
  )
  rl.close()
  process.exit(code)
}
