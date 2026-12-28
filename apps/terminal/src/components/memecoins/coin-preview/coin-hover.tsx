// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The closer look at a memecoin, beside its row on a board. How it opens and
 * where it stands is `hover-card/row-hover.tsx`; C copies the address.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import { CoinHead, CoinRead } from './coin-read'
import { copyCoinAddress, countPreview } from './preview-events'
import { chainNameOf } from './verdict-words'
import type { RefObject } from 'react'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

import {
  CardKey,
  HoverCard,
  useRowHover,
} from '@/components/hover-card/row-hover'
import {
  useCoinChart,
  useLegendHolders,
  useLookAlikes,
} from '@/hooks/use-coin-preview'
import { useTick } from '@/hooks/use-tick'
import { truncateAddress } from '@/lib/dex/pool-math'
import { coinKey } from '@/lib/memecoins/coin-key'

const COPIED_MS = 1400

export function CoinHover({
  list,
  rows,
  stage,
}: {
  /** What scrolls. Its rows and blocks carry `data-peek`. */
  list: RefObject<HTMLElement | null>
  rows: ReadonlyArray<LaunchpadToken>
  stage: LaunchpadStage
}) {
  const { look, near } = useRowHover(list, () => countPreview(stage, 'desktop'))
  const holders = useLegendHolders(rows, near)
  const token = look && rows.find((row) => coinKey(row) === look.id)
  if (!token || !list.current) return null
  return (
    <HoverCard className="coin-read" list={list.current} look={look}>
      <CoinCard
        checking={holders.isChecking(token)}
        stage={stage}
        token={holders.withHolders(token)}
      />
    </HoverCard>
  )
}

function CoinCard({
  checking,
  stage,
  token,
}: {
  checking: boolean
  stage: LaunchpadStage
  token: LaunchpadToken
}) {
  const now = useTick()
  const chart = useCoinChart(token)
  const lookAlikes = useLookAlikes(token)
  return (
    <>
      <CoinHead now={now} token={token} />
      <CoinRead
        chart={chart}
        checking={checking}
        lookAlikes={lookAlikes}
        now={now}
        token={token}
      />
      {chainNameOf(token) && (
        <CopyKey address={token.address} key={coinKey(token)} stage={stage} />
      )}
    </>
  )
}

/** The one thing you do with a coin from here that is not opening it. */
function CopyKey({
  address,
  stage,
}: {
  address: string
  stage: LaunchpadStage
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(0)

  useEffect(() => {
    if (copied === 0) return
    const timer = setTimeout(() => setCopied(0), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <p className="mt-[11px] flex items-center gap-2">
      <CardKey
        letter="C"
        onPress={() => {
          void copyCoinAddress(address, stage, 'desktop').then((done) => {
            if (done) setCopied((n) => n + 1)
          })
        }}
      />
      <span className={cn('font-medium', !copied && 'text-quiet')}>
        {t(
          copied ? 'memecoins.preview.copied' : 'memecoins.preview.copyAddress',
        )}
      </span>
      <span className="ml-auto font-mono text-[0.92em] text-quiet">
        {truncateAddress(address, 4, 4)}
      </span>
    </p>
  )
}
