// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who is signed in, asked once and remembered for a minute.
 *
 * Every App Server request carries the session token, so every request starts
 * with this question. Two things keep it from becoming a round trip of its own
 * in front of each of them: callers at the same moment share one answer, and
 * the answer is kept.
 *
 * "Nobody is signed in" is an answer too, and it is the one that used to be
 * thrown away: a visitor without an account paid a trip to the session endpoint
 * before every list, logo and calendar the terminal asked for.
 *
 * What an answer is kept FOR is the token this browser holds. Signing in or
 * out changes that token, in this window or in another one, and from then on
 * the old answer is about somebody else, so the next caller asks again.
 */

export type SessionTokenSource = {
  /** The bearer token this browser holds, or an empty string. */
  heldToken: () => string
  /**
   * Ask the server. `null` is "nobody is signed in"; a rejection is "it could
   * not say", which is never remembered.
   */
  ask: () => Promise<string | null>
  now?: () => number
}

export const SESSION_TOKEN_TTL_MS = 60_000

export function createSessionTokenCache({
  heldToken,
  ask,
  now = Date.now,
}: SessionTokenSource) {
  let kept: { token: string | null; held: string; until: number } | null = null
  let asking: { held: string; answer: Promise<string | null> } | null = null

  const get = (): Promise<string | null> => {
    const held = heldToken()
    if (kept && kept.held === held && now() < kept.until) {
      return Promise.resolve(kept.token)
    }
    if (asking && asking.held === held) return asking.answer

    const mine = {
      held,
      answer: ask().then(
        (token) => {
          if (asking === mine) {
            asking = null
            // An answer that names a session may have renewed the token on its
            // way in, and is about the new one. "Nobody" is only ever about
            // the token it was asked with: somebody may have signed in since.
            kept = {
              token,
              held: token ? heldToken() : held,
              until: now() + SESSION_TOKEN_TTL_MS,
            }
          }
          return token
        },
        () => {
          if (asking === mine) asking = null
          return null
        },
      ),
    }
    asking = mine
    return mine.answer
  }

  return {
    get,
    /** Forget the answer, and one that is still on its way. */
    clear: () => {
      kept = null
      asking = null
    },
  }
}
