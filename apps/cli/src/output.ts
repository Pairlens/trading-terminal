// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a command says, and how it says no.
 *
 * Answers go to stdout and everything else to stderr, both as JSON, because
 * whoever runs this is as often a script or an AI agent as a person. A person
 * at a keyboard gets the same JSON spread out.
 */

export type Refusal =
  /** The command itself is wrong: a flag, a number, a market. */
  | 'usage'
  /** It could not be answered. Nothing was sent. */
  | 'error'
  /** `setup` has not been run, or has to be run again. */
  | 'setup-required'
  /** Live orders have not been switched on for this machine. */
  | 'live-off'
  /** This exchange may not be used from the declared country. Nothing was sent. */
  | 'closed-here'
  /** A live order above a limit set in `setup`. Nothing was sent. */
  | 'over-limit'
  /** The exchange, or the check in front of it, said no. */
  | 'rejected'
  /** An order went out and no answer came back. It may be resting. */
  | 'unknown'

export class CliError extends Error {
  constructor(
    readonly status: Refusal,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message)
    this.name = 'CliError'
  }
}

/** Some exchanges answer an error with a whole page. */
const LONGEST_ERROR = 600

function toJson(value: unknown, spread: boolean): string {
  return JSON.stringify(value, null, spread ? 2 : undefined)
}

export function print(value: unknown): void {
  console.log(toJson(value, process.stdout.isTTY === true))
}

/** Something worth knowing next to an answer that is right as it is. */
export function note(message: string): void {
  console.error(
    toJson({ status: 'note', message }, process.stderr.isTTY === true),
  )
}

/** What went wrong, in the words of whoever it went wrong for. */
export function messageOf(error: unknown): string {
  // The plugin manager wraps what a connector threw. There is one connector.
  const told =
    error instanceof Error && error.cause instanceof Error ? error.cause : error
  const text = told instanceof Error ? told.message : String(told)
  return text.length > LONGEST_ERROR
    ? `${text.slice(0, LONGEST_ERROR)}...`
    : text
}

export function printError(error: unknown): void {
  const known = error instanceof CliError
  console.error(
    toJson(
      {
        status: known ? error.status : 'error',
        error: messageOf(error),
        ...(known ? error.details : {}),
      },
      process.stderr.isTTY === true,
    ),
  )
}
