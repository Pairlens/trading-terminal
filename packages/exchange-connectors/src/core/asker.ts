// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Asks an exchange something: within its budget, never twice at the same time,
 * and with one kind of answer when it says no.
 */

import { ExchangeError, isExchangeError, mayPass } from '../errors'
import { readJson } from './json'
import { createRequestLimiter } from './limiter'
import type { Ask, Asks, ExchangeFile, Signature, Where } from '../format'
import type { Network } from '../network'
import type { TroubleKind } from '../errors'

const TIMEOUT_MS = 15_000
/** How long to stay away after a "too many requests" that did not say. */
const COOL_OFF_MS = 10_000
/** A list this long is an exchange that sends the same page again and again. */
const MOST_PAGES = 100
/** An exchange that says it is asked too often, and that this is over soon. */
const SOON_MS = 3_000
/** How often a question waits for that, before whoever asked hears of it. */
const WAITS = 3
/** How long before what was sent back unread is sent again, each time. */
const SEND_AGAIN_MS = [20, 100, 400]

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

export type Signer = (ask: Ask<unknown>) => Promise<Signature>

export type Asker = <T>(ask: Ask<T>, sign?: Signer) => Promise<T>

/** Several requests that make one answer. */
export async function askAll<T, TAsk>(
  ask: (one: TAsk) => Promise<unknown>,
  { asks, more, evenSome, read }: Asks<T, TAsk>,
  unreadable: (cause: unknown) => ExchangeError,
): Promise<T> {
  const all = (each: Array<TAsk>): Promise<Array<unknown>> => {
    const answers = each.map((one) => ask(one))
    return evenSome ? those(answers) : Promise.all(answers)
  }
  const answers = await all(asks)
  if (more) answers.push(...(await all(more(answers))))
  try {
    return read(answers)
  } catch (cause) {
    throw unreadable(cause)
  }
}

/** The answers that came, and null for each that did not. */
async function those(
  answers: Array<Promise<unknown>>,
): Promise<Array<unknown>> {
  const all = await Promise.allSettled(answers)
  const failed = all.find((each) => each.status === 'rejected')
  if (failed && all.every((each) => each.status === 'rejected')) {
    throw failed.reason
  }
  return all.map((each) => (each.status === 'fulfilled' ? each.value : null))
}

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

  const home = (): string => {
    const found = file.rest(where())
    if (found !== null) return found
    throw trouble('refused', `${file.name} has no test network`)
  }

  const fetchAnswer = async (
    ask: Ask<unknown>,
    from: string,
    sign?: Signer,
    sentBack = 0,
  ): Promise<unknown> => {
    if ((ask.needsApp || file.needsApp) && network.isWebPage) {
      if (typeof ask.needsApp === 'object') return ask.needsApp.answers
      throw trouble('needs-app', `${file.name} lets no web page read this`)
    }
    if (ask.urgent) budget.spend(ask.weight)
    else await budget.acquire(ask.weight)
    // Signed now and not before the wait: a signature has a moment in it.
    const { to, headers, body } = sign ? { ...ask, ...(await sign(ask)) } : ask
    const url = to.startsWith('/') ? from + to : to
    const all = { ...file.headers?.(where()), ...headers }
    const stop = new AbortController()
    const timer = setTimeout(
      () => stop.abort(),
      options.timeoutMs ?? TIMEOUT_MS,
    )
    let response: Response
    let text: string
    try {
      response = await network.fetch(url, {
        method: ask.method ?? 'GET',
        headers: all,
        body,
        signal: stop.signal,
      })
      text = await response.text()
    } catch (cause) {
      const mayBeNo = sign && network.isWebPage && file.account?.hidesNo
      throw trouble(
        'network',
        stop.signal.aborted
          ? `${file.name} did not answer in time`
          : mayBeNo
            ? `${file.name} could not be reached, or it did not accept the key. A web page cannot tell which`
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
    if (no?.again && sign && sentBack < SEND_AGAIN_MS.length) {
      await wait(SEND_AGAIN_MS[sentBack])
      return fetchAnswer(ask, from, sign, sentBack + 1)
    }
    const kind = no?.kind ?? kindOf(response.status)
    const retryAfterMs =
      no?.retryAfterMs ??
      waitOf(response.headers.get('Retry-After')) ??
      (kind === 'busy' ? COOL_OFF_MS : undefined)
    if (kind === 'busy' && retryAfterMs) {
      budget.cooldown(retryAfterMs)
      const isQuestion = (ask.method ?? 'GET') === 'GET' && !ask.urgent
      // Only where its file knows how long that is. Anything else is a guess.
      const isSoon = (no?.retryAfterMs ?? Infinity) <= SOON_MS
      if (isQuestion && isSoon && sentBack < WAITS) {
        return fetchAnswer(ask, from, sign, sentBack + 1)
      }
    }
    throw trouble(kind, sentence(file.name, kind), {
      said: no?.said ?? wordsIn(answer),
      status: response.status,
      retryAfterMs,
    })
  }

  const unreadable = (cause?: unknown) =>
    trouble(
      'unreadable',
      `${file.name} answered in a way this version does not know`,
      { cause },
    )

  /** All of a list, or nothing: half of it would look like all of it. */
  const fetchPages = async (
    ask: Ask<unknown>,
    next: NonNullable<Ask<unknown>['next']>,
    from: string,
    sign?: Signer,
  ): Promise<Array<unknown>> => {
    const pages: Array<unknown> = []
    let to: string | null = ask.to
    while (to !== null) {
      if (pages.length === MOST_PAGES) throw unreadable()
      const page = await fetchAnswer({ ...ask, to }, from, sign)
      pages.push(page)
      try {
        to = next(page, to)
      } catch (cause) {
        throw unreadable(cause)
      }
    }
    return pages
  }

  const askOnce = async <T>(ask: Ask<T>, sign?: Signer): Promise<T> => {
    // The answer depends on where somebody is, so a new country asks anew.
    const from = ask.to.startsWith('/') ? home() : ''
    const key = `${ask.method} ${from}${ask.to} ${ask.body ?? ''}`
    // What is signed is never shared: two orders alike are two orders.
    let answer = sign ? undefined : underway.get(key)
    if (!answer) {
      answer = ask.next
        ? fetchPages(ask, ask.next, from, sign)
        : fetchAnswer(ask, from, sign)
      if (!sign) {
        answer = answer.finally(() => underway.delete(key))
        underway.set(key, answer)
      }
    }
    const said = await answer
    try {
      return ask.read(said)
    } catch (cause) {
      if (cause instanceof ExchangeError) throw cause
      throw unreadable(cause)
    }
  }

  return async <T>(first: Ask<T>, sign?: Signer): Promise<T> => {
    let ask = first
    for (;;) {
      try {
        return await askOnce(ask, sign)
      } catch (error) {
        const other =
          isExchangeError(error) && error.said !== null && !mayPass(error)
            ? ask.orElse?.(error.said)
            : null
        if (!other) throw error
        if ('answer' in other) return other.answer
        ask = other
      }
    }
  }
}

/** A short answer that is not data is what the exchange has to say. */
function wordsIn(answer: unknown): string | undefined {
  if (typeof answer !== 'string') return undefined
  const words = answer.trim()
  return words && words.length < 200 && !words.startsWith('<')
    ? words
    : undefined
}

function kindOf(status: number): TroubleKind {
  if (status === 429 || status === 418) return 'busy'
  if (status === 451) return 'region'
  if (status === 401) return 'key'
  // 408 is an exchange that gave up waiting for itself, and may have done it.
  if (status === 408 || status >= 500) return 'network'
  return 'refused'
}

export function sentence(name: string, kind: TroubleKind): string {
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
    case 'gone':
      return `${name} has no such open order`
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

/**
 * Lets what only reads go out one after the other, for an exchange whose
 * signatures count up: of two that leave together the second may arrive first,
 * and then the other one is refused. An order waits for none of that.
 */
export function inTurn(ask: Asker): Asker {
  const orders = new Set<Promise<unknown>>()
  let reads: Promise<unknown> = Promise.resolve()
  return <T>(question: Ask<T>, sign?: Signer): Promise<T> => {
    if (!sign) return ask(question)
    if (question.urgent) {
      const order = ask(question, sign)
      const over = order.catch(() => {}).finally(() => orders.delete(over))
      orders.add(over)
      return order
    }
    const read = reads
      .then(() => Promise.all(orders))
      .then(() => ask(question, sign))
    reads = read.catch(() => {})
    return read
  }
}
