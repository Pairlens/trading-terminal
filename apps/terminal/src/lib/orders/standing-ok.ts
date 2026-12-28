// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Do not ask me each time": orders an AI may place without a tap.
 *
 * A person gives it, for this session, for today or for good. On paper it
 * counts everywhere. With real money it counts on one exchange, so nobody
 * allows more than the card in front of them says. The assistant has its own
 * list (`stores/trade-consent-store.ts`) and so has every agent from outside
 * (`lib/agents/connected.ts`): what one was allowed covers nobody else.
 *
 * It stands in for the tap and for nothing else. The risk limits, the lock and
 * "Before you trade" apply to these orders like to every other one. A profile
 * that has not accepted the current acknowledgments has no standing OK at all,
 * and cannot give one.
 */
import { appRun, appRunKnown } from '@/lib/app-run'
import { requireUnlockForTrade } from '@/lib/security/lock-store'
import { isTradingReady, requestTradingSetup } from '@/lib/trading-readiness'

export const LASTS = ['session', 'today', 'always'] as const
export type Lasts = (typeof LASTS)[number]

export type OrderMode = 'paper' | 'live'

/** Which orders: every paper account, or the live ones on one exchange. */
export type OkFor =
  { mode: 'paper'; market: null } | { mode: 'live'; market: string }

export type StandingOk = OkFor & {
  lasts: Lasts
  /** When today ends. Null for the other two. */
  until: number | null
  /** Which run of the app it was given in. Null for the other two. */
  run: string | null
  /**
   * Given to an assistant that had read the web by then, by somebody who was
   * told so. Without it, reading the web pauses it (`outside-text.ts`).
   */
  evenAfterWeb: boolean
}

export const okFor = (mode: OrderMode, market: string): OkFor =>
  mode === 'paper'
    ? { mode, market: null }
    : { mode, market: market.toLowerCase() }

const isFor = (ok: OkFor, wanted: OkFor): boolean =>
  ok.mode === wanted.mode && ok.market === wanted.market

const over = ({ lasts, until, run }: StandingOk): boolean =>
  (lasts === 'today' && (until === null || Date.now() >= until)) ||
  (lasts === 'session' && (run === null || run !== appRun()))

/** The ones that have not run out. */
export const stillGiven = (oks: ReadonlyArray<StandingOk>): Array<StandingOk> =>
  oks.filter((ok) => !over(ok))

/** What lets this order go without a tap, or nothing. */
export function standingOk(
  oks: ReadonlyArray<StandingOk>,
  mode: OrderMode,
  market: string,
): StandingOk | undefined {
  if (!isTradingReady()) return undefined
  const wanted = okFor(mode, market)
  return stillGiven(oks).find((ok) => isFor(ok, wanted))
}

/** One for each: the last word counts. Drops what ran out on the way. */
export const withOk = (
  oks: ReadonlyArray<StandingOk>,
  ok: StandingOk,
): Array<StandingOk> => [...withoutOk(oks, ok), ok]

export const withoutOk = (
  oks: ReadonlyArray<StandingOk>,
  gone: OkFor,
): Array<StandingOk> => stillGiven(oks).filter((ok) => !isFor(ok, gone))

function midnight(): number {
  const now = new Date()
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  ).getTime()
}

/**
 * A person allows it. Null when they walk away from "Before you trade", or
 * from the password they want to be asked for: then nothing was allowed.
 *
 * `password` is for whoever sends these orders without asking for it again.
 */
export async function giveOk(
  what: OkFor,
  lasts: Lasts,
  { password, evenAfterWeb }: { password: boolean; evenAfterWeb: boolean },
): Promise<StandingOk | null> {
  if (!(await requestTradingSetup('order'))) return null
  if (password && !(await requireUnlockForTrade())) return null
  await appRunKnown
  return {
    ...what,
    lasts,
    until: lasts === 'today' ? midnight() : null,
    run: lasts === 'session' ? appRun() : null,
    evenAfterWeb,
  }
}

function readOk(value: unknown): StandingOk | null {
  if (typeof value !== 'object' || value === null) return null
  const { mode, market, lasts, until, run, evenAfterWeb } = value as Record<
    string,
    unknown
  >
  const known = LASTS.find((it) => it === lasts)
  if (!known) return null
  const rest = {
    lasts: known,
    until: typeof until === 'number' ? until : null,
    run: typeof run === 'string' ? run : null,
    evenAfterWeb: evenAfterWeb === true,
  }
  if (mode === 'paper') return { ...okFor(mode, ''), ...rest }
  return mode === 'live' && typeof market === 'string' && market !== ''
    ? { ...okFor(mode, market), ...rest }
    : null
}

/** What cannot be read is not allowed. */
export const readOks = (value: unknown): Array<StandingOk> =>
  (Array.isArray(value) ? value : []).map(readOk).filter((ok) => ok !== null)

/** For a model, which has to know what it may do and until when. */
export const okInWords = ({ mode, market, lasts, until }: StandingOk) => ({
  accounts: mode === 'paper' ? 'every paper account' : `live on ${market}`,
  until:
    lasts === 'today' && until !== null
      ? new Date(until).toISOString()
      : lasts === 'session'
        ? 'Pairlens is closed'
        : 'the user takes it back',
})
