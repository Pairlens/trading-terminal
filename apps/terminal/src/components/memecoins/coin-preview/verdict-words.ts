// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The verdict in words: what the card's band says and what a shield is named. */
import type { TFunction } from 'i18next'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

import type { CoinVerdict, CoinWarning } from '@/lib/memecoins/verdict'
import {
  formatCount,
  formatMcap,
} from '@/components/memecoins/memecoin-pane-primitives'
import { dexChain } from '@/lib/dex/chain-catalog'
import { VENUE_BY_CHAIN } from '@/lib/memecoins/venue-by-chain'

/** 0.391 is "39%", and something under one per cent is not nothing. */
export function formatShare(share: number): string {
  if (share <= 0) return '0%'
  return share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`
}

/** As the lists print it, and an empty pool is worth nothing rather than "·". */
export const formatUsd = (value: number): string =>
  value < 1 ? '$0' : formatMcap(value)

/** Null for a coin that no chain we know has a contract of. */
export const chainNameOf = (token: LaunchpadToken): string | null =>
  dexChain(VENUE_BY_CHAIN[token.chain])?.displayName ?? null

function warningWords(t: TFunction, warning: CoinWarning): string {
  switch (warning.id) {
    case 'mint':
      return t('memecoins.preview.warning.mint')
    case 'freeze':
      return t('memecoins.preview.warning.freeze')
    case 'drained':
      return t('memecoins.preview.warning.drained')
    case 'factory':
      return t('memecoins.preview.warning.factory', {
        count: warning.coins,
        made: formatCount(warning.coins),
      })
    case 'liquidity':
      return t('memecoins.preview.warning.liquidity', {
        value: formatUsd(warning.usd),
      })
    default:
      return t(`memecoins.preview.warning.${warning.id}`, {
        share: formatShare(warning.share),
      })
  }
}

export function verdictWords(
  t: TFunction,
  verdict: CoinVerdict,
  token: LaunchpadToken,
): { title: string; detail: string } {
  const { warnings, checks, missing, reason } = verdict
  const gaps = t('memecoins.preview.gaps', { missing, checks })
  const [worst] = warnings
  if (worst) {
    const title = warningWords(t, worst)
    if (warnings.length > 1) {
      const count = warnings.length - 1
      return { title, detail: t('memecoins.preview.more', { count }) }
    }
    return {
      title,
      detail:
        missing > 0 ? gaps : t('memecoins.preview.onlyWarning', { checks }),
    }
  }
  if (reason === 'early') {
    return {
      title: t('memecoins.preview.early'),
      detail: t('memecoins.preview.earlyBody', { count: token.holders ?? 0 }),
    }
  }
  if (reason === 'thin-data') {
    return { title: t('memecoins.preview.thinData'), detail: gaps }
  }
  if (reason === 'no-holders') {
    const chain = chainNameOf(token)
    return {
      title: t('memecoins.preview.noHolders'),
      detail: chain
        ? t('memecoins.preview.noHoldersOn', { chain })
        : t('memecoins.preview.noChain'),
    }
  }
  return {
    title: t('memecoins.preview.none'),
    detail:
      missing > 0
        ? t('memecoins.preview.noneWithGaps', {
            count: checks - missing,
            missing,
          })
        : t('memecoins.preview.noneBody', { count: checks }),
  }
}
