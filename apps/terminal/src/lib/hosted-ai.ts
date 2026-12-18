// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hosted AI is OFF unless a deployment asks for it.
 *
 * The assistant runs on the AI the user connects: an API key, an OpenRouter
 * sign-in, a model on their own machine. Pairlens used to sell inference too
 * ("Pairlens Intelligence"), and every AI surface led with a sign-in and a
 * price. That funnel is gone from a stock build: the bundled Pairlens Cloud
 * plugin declares no `ai:inference`, nothing renders a plan button, and the
 * resolver can only ever pick a provider the user set up.
 *
 * `VITE_PAIRLENS_HOSTED_AI=1` at build time brings the old path back for a
 * deployment that still wants it: the hosted capabilities at priority 90
 * (still behind every connected provider), the plan buttons, the billing
 * section in Settings. One switch, read in one place, so "is hosted AI on"
 * never has two answers in the same build.
 */

/** Parse the raw env value. Only an explicit yes turns it on. */
export function parseHostedAiFlag(raw: string | undefined): boolean {
  if (!raw) return false
  const value = raw.trim().toLowerCase()
  return value === '1' || value === 'true' || value === 'yes' || value === 'on'
}

function readFlag(): string | undefined {
  try {
    return import.meta.env.VITE_PAIRLENS_HOSTED_AI
  } catch {
    return undefined
  }
}

let cached: boolean | null = null

/** True when this build sells hosted inference. False by default. */
export function hostedAiEnabled(): boolean {
  if (cached === null) cached = parseHostedAiFlag(readFlag())
  return cached
}

/** Test seam: drop the memoized env parse. */
export function resetHostedAiFlagCache(): void {
  cached = null
}
