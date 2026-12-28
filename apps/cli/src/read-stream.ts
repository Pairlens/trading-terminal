// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One answer out of a stream, always within a limit.
 *
 * A stream has no way to say "that pair does not exist" or "not in your
 * country": it reconnects, for ever. A window shows that it is waiting, but a
 * script that called this would hang with it.
 */
import { lastComplaint } from './complaints'
import { CliError, messageOf } from './output'

/** How long the first answer may take: a socket, its market table, a frame. */
export const GIVE_UP_MS = 20_000
/** How long an answer with holes in it waits for the next frame. */
export const SETTLE_MS = 1_500

/** No such pair, or not from this country. Waiting changes neither. */
const HOPELESS =
  /does not have (a )?market symbol|could not resolve|not available in|status code: (403|451)/i

export type Subscribe = (tell: (data: unknown) => void) => () => void

export async function firstAnswer<T>(
  subscribe: Subscribe,
  options: {
    /** For the error: `price for BTC-USDT on okx`. */
    what: string
    /** The next frame on top of what is there. Null while there is nothing. */
    add: (soFar: T | null, frame: unknown) => T | null
    complete: (answer: T) => boolean
    giveUpMs?: number
    settleMs?: number
  },
): Promise<T> {
  const { what, add, complete } = options
  const giveUpMs = options.giveUpMs ?? GIVE_UP_MS
  let answer: T | null = null
  const timers: Array<ReturnType<typeof setTimeout>> = []
  let stop: (() => void) | undefined

  try {
    return await new Promise<T>((resolve, reject) => {
      const fail = (when = '') => {
        const said = lastComplaint()
        reject(
          new CliError(
            'error',
            `No ${what}${when}.`,
            said === undefined ? {} : { reason: messageOf(said) },
          ),
        )
      }
      timers.push(
        setTimeout(() => fail(` after ${giveUpMs / 1000} seconds`), giveUpMs),
        setInterval(() => {
          if (HOPELESS.test(lastComplaint() ?? '')) fail()
        }, 100),
      )
      stop = subscribe((frame) => {
        const first = answer === null
        answer = add(answer, frame)
        if (answer === null) return
        if (complete(answer)) resolve(answer)
        else if (first) {
          const settled = answer
          timers.push(
            setTimeout(
              () => resolve(answer ?? settled),
              options.settleMs ?? SETTLE_MS,
            ),
          )
        }
      })
    })
  } finally {
    for (const timer of timers) clearTimeout(timer)
    stop?.()
  }
}

/** Runs until Ctrl+C. */
export async function untilStopped(subscribe: () => void): Promise<never> {
  subscribe()
  process.on('SIGINT', () => {
    if (process.stdout.isTTY) console.log('')
    process.exit(0)
  })
  return new Promise<never>(() => {})
}
