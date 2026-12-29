// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Asks an exchange something: within its budget, never twice at the same time,
 * and with one kind of answer when it says no.
 */

import { ExchangeError } from '../errors'
import { readJson } from './json'
import { createRequestLimiter } from './limiter'
import type { Ask, ExchangeFile, Where } from '../format'
import type { Network } from '../network'
import type { TroubleKind } from '../errors'

const TIMEOUT_MS = 15_000
/** How long to stay away after a "too many requests" that did not say. */
const COOL_OFF_MS = 10_000

export type Asker = <T>(ask: Ask<T>) => Promise<T>

export type AskerOptions = {
  file: ExchangeFile
  network: Network
  where: () => Where
  timeoutMs?: number
}

export function createAsker(options: AskerOptions): Asker {
  const { file, network, where } = options
  const budget = createRequestLimiter({
    capacity: file.budget.weight,
    windowMs: file.budget.perMs,
  })
  /** What is on its way, so the same question asked twice goes out once. */
  const underway = new Map<string, Promise<unknown>>()

  const trouble = (
    kind: TroubleKind,
    message: string,
    more?: ConstructorParameters<typeof ExchangeError>[3],
  ) => new ExchangeError(kind, file.id, message, more)

  const fetchAnswer = async (
    url: string,
    init: RequestInit,
    weight: number,
  ): Promise<unknown> => {
    await budget.acquire(weight)
    const stop = new AbortController()
    const timer = setTimeout(
      () => stop.abort(),
      options.timeoutMs ?? TIMEOUT_MS,
    )
    let response: Response
    let text: string
    try {
      response = await network.fetch(url, { ...init, signal: stop.signal })
      text = await response.text()
    } catch (cause) {
      throw trouble(
        'network',
        stop.signal.aborted
          ? `${file.name} did not answer in time`
          : `${file.name} could not be reached`,
        { cause },
      )
    } finally {
      clearTimeout(timer)
    }

    let answer: unknown = text
    try {
      answer = readJson(text)
    } catch {
      // Fine for a page that says no. Not for one that says yes, see below.
      if (response.ok) {
        throw trouble(
          'unreadable',
          `${file.name} answered with something that is not data`,
          { status: response.status },
        )
      }
    }

    const no = file.refusal?.(response.status, answer) ?? null
    if (!no && response.ok) return answer
    const kind = no?.kind ?? kindOf(response.status)
    const retryAfterMs =
      no?.retryAfterMs ??
      waitOf(response.headers.get('Retry-After')) ??
      (kind === 'busy' ? COOL_OFF_MS : undefined)
    if (kind === 'busy' && retryAfterMs) budget.cooldown(retryAfterMs)
    throw trouble(kind, sentence(file.name, kind), {
      said: no?.said,
      status: response.status,
      retryAfterMs,
    })
  }

  return async <T>(ask: Ask<T>): Promise<T> => {
    const method = ask.method ?? 'GET'
    let url = ask.to
    if (url.startsWith('/')) {
      const home = file.rest(where())
      if (home === null) {
        throw trouble('refused', `${file.name} has no test network`)
      }
      url = home + url
    }
    const key = `${method} ${url} ${ask.body ?? ''}`
    let answer = underway.get(key)
    if (!answer) {
      answer = fetchAnswer(
        url,
        { method, headers: ask.headers, body: ask.body },
        ask.weight ?? 1,
      ).finally(() => underway.delete(key))
      underway.set(key, answer)
    }
    const said = await answer
    try {
      return ask.read(said)
    } catch (cause) {
      if (cause instanceof ExchangeError) throw cause
      throw trouble(
        'unreadable',
        `${file.name} answered in a way this version does not know`,
        { cause },
      )
    }
  }
}

function kindOf(status: number): TroubleKind {
  if (status === 429 || status === 418) return 'busy'
  if (status === 451) return 'region'
  if (status === 401) return 'key'
  if (status >= 500) return 'network'
  return 'refused'
}

function sentence(name: string, kind: TroubleKind): string {
  switch (kind) {
    case 'busy':
      return `${name} was asked too often and wants a break`
    case 'region':
      return `${name} does not serve this region`
    case 'key':
      return `${name} did not accept the key`
    case 'network':
      return `${name} has trouble of its own right now`
    case 'unlisted':
      return `${name} does not have this market`
    default:
      return `${name} said no`
  }
}

/** A `Retry-After` header: seconds, or a moment. */
function waitOf(header: string | null): number | undefined {
  if (!header) return undefined
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const moment = Date.parse(header)
  return Number.isNaN(moment) ? undefined : Math.max(0, moment - Date.now())
}
