// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two reads the coin preview makes and the lists do not.
 *
 * Both spend the same per-IP budget as the lists and the swap ticket, so they
 * are asked for when somebody looks and not before: the chart of one coin once
 * a pointer has rested on it, and the holders of the Legendary coins once,
 * all together, when a pointer enters that list.
 *
 * Solana only. No other chain has a keyless source for either.
 */
import { mintOfPair } from '../jupiter-dex-connector/chart-client'
import { parseAudit } from './audit'
import { jupiterFetch } from './rate-limiter'
import type { RawAudit } from './audit'
import type {
  LaunchpadBar,
  LaunchpadChart,
  LaunchpadHolders,
} from '@pairlens/shared/instrument-types'

const CHART = 'https://datapi.jup.ag/v2/charts'
const ASSETS = 'https://datapi.jup.ag/v1/assets/search'

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

/** Bars the preview has room for. */
export const PREVIEW_BARS = 60

/**
 * How long a bar is, by the age of the coin, so that its whole life fits in
 * sixty of them for as long as it can: a mint of forty seconds is drawn by the
 * second and one of three days by the hour.
 */
const STEPS: ReadonlyArray<{ under: number; barMs: number; id: string }> = [
  { under: MINUTE, barMs: SECOND, id: '1_SECOND' },
  { under: 15 * MINUTE, barMs: 15 * SECOND, id: '15_SECOND' },
  { under: HOUR, barMs: MINUTE, id: '1_MINUTE' },
  { under: 5 * HOUR, barMs: 5 * MINUTE, id: '5_MINUTE' },
  { under: 15 * HOUR, barMs: 15 * MINUTE, id: '15_MINUTE' },
  { under: Infinity, barMs: HOUR, id: '1_HOUR' },
]

export function chartStep(ageMs: number | null): { barMs: number; id: string } {
  const age = ageMs === null ? Infinity : Math.max(0, ageMs)
  return STEPS.find((step) => age < step.under) ?? STEPS[STEPS.length - 1]
}

type RawBar = Partial<
  Record<'time' | 'open' | 'high' | 'low' | 'close', unknown>
>

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function parseBar(raw: RawBar): LaunchpadBar | null {
  const time = finite(raw.time)
  const open = finite(raw.open)
  const high = finite(raw.high)
  const low = finite(raw.low)
  const close = finite(raw.close)
  if (time === null || open === null || high === null) return null
  if (low === null || close === null) return null
  // SECONDS on this endpoint, milliseconds everywhere in the terminal.
  return { time: time * 1000, open, high, low, close }
}

export async function fetchPreviewChart(
  address: string,
  createdAtMs: number | null,
  now: number,
): Promise<LaunchpadChart> {
  const mint = mintOfPair(address)
  if (!mint) throw new Error('The coin preview draws Solana coins only')
  const { barMs, id } = chartStep(
    createdAtMs === null ? null : now - createdAtMs,
  )
  // Further back than what is drawn: a coin nobody traded in the last hour
  // still has a price, and it is the close of a bar from before that.
  const from = Math.max(
    now - barMs * PREVIEW_BARS * 4,
    createdAtMs === null ? 0 : createdAtMs - barMs,
  )
  const res = await jupiterFetch(
    `${CHART}/${mint}?interval=${id}&from=${Math.floor(from)}&to=${now}` +
      `&candles=${PREVIEW_BARS}&type=price`,
  )
  if (!res.ok) throw new Error(`Jupiter charts API ${res.status}`)
  const body = (await res.json()) as { candles?: Array<RawBar> }
  const bars = (Array.isArray(body.candles) ? body.candles : [])
    .map(parseBar)
    .filter((bar): bar is LaunchpadBar => bar !== null)
    .sort((a, b) => a.time - b.time)
  return { barMs, bars }
}

type RawHolders = {
  id?: string
  liquidity?: number
  holderCount?: number
  audit?: RawAudit
}

/** By address. A coin the source does not know is absent. */
export async function fetchHolders(
  addresses: ReadonlyArray<string>,
): Promise<Record<string, LaunchpadHolders>> {
  const mints = addresses.filter((address) => mintOfPair(address) === address)
  if (mints.length === 0) return {}
  const res = await jupiterFetch(`${ASSETS}?query=${mints.join(',')}`)
  if (!res.ok) throw new Error(`Jupiter assets API ${res.status}`)
  const body: unknown = await res.json()
  const out: Record<string, LaunchpadHolders> = {}
  for (const raw of Array.isArray(body) ? (body as Array<RawHolders>) : []) {
    // The search also matches names, so only what was asked for comes back.
    if (!raw.id || !mints.includes(raw.id)) continue
    out[raw.id] = {
      audit: parseAudit(raw.audit),
      liquidityUsd: finite(raw.liquidity),
      holders: finite(raw.holderCount),
    }
  }
  return out
}
