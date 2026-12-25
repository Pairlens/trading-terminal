// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A closer look at a coin, under the row it came from.
 *
 * It is the card of the desktop at the size of a phone, without the name: the
 * row that was held stands in the top of it (`use-coin-wheel.ts`) and already
 * says that. What a phone adds is what you do next, in reach of the thumb.
 */
import { memo, useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BigButton, IconButton } from '../../primitives/phone-kit'
import type { Ref } from 'react'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'
import {
  CoinRead,
  useCoinOrigin,
} from '@/components/memecoins/coin-preview/coin-read'
import { copyCoinAddress } from '@/components/memecoins/coin-preview/preview-events'
import { useCoinChart, useLookAlikes } from '@/hooks/use-coin-preview'
import { useTick } from '@/hooks/use-tick'
import { formatPrice } from '@/lib/format-price'
import { haptic } from '@/lib/haptics'
import { coinKey } from '@/lib/memecoins/coin-key'
import { VENUE_BY_CHAIN } from '@/lib/memecoins/venue-by-chain'

const COPIED_MS = 1300

export const CoinSheet = memo(function CoinSheet({
  token,
  tallest,
  checking,
  onChart,
  onTrade,
  ref,
}: {
  token: LaunchpadToken
  /** The coin of this list with the most to say about it. */
  tallest: LaunchpadToken | null
  /** Who holds it is still on its way. */
  checking: boolean
  onChart: (token: LaunchpadToken) => void
  onTrade: (token: LaunchpadToken) => void
  ref: Ref<HTMLElement>
}) {
  const { t } = useTranslation()
  const now = useTick()
  const chart = useCoinChart(token)
  const lookAlikes = useLookAlikes(token)
  const origin = useCoinOrigin(token, now)
  const coin = coinKey(token)
  // A chain that no connector routes has nothing to open.
  const routed = token.chain in VENUE_BY_CHAIN

  return (
    <section
      aria-labelledby="pl-coin-sheet"
      className="pl-coin-sheet pds-float"
      ref={ref}
      role="dialog"
      tabIndex={-1}
    >
      <h3 aria-live="polite" className="sr-only" id="pl-coin-sheet">
        {t('memecoins.preview.closer', { symbol: token.symbol })}
      </h3>
      <div className="pl-coin-sheet-scroll" data-pull-list>
        <div className="grid">
          {tallest && <Room token={tallest} />}
          <div className="flex flex-col [grid-area:1/1]">
            <p className="flex h-[30px] shrink-0 items-baseline gap-2.5">
              <strong className="font-display text-[26px] leading-none font-semibold tracking-[-0.045em] tabular-nums">
                {token.priceUsd === null ? '--' : formatPrice(token.priceUsd)}
              </strong>
              <span className="ml-auto min-w-0 truncate text-[13.5px] text-quiet">
                {origin}
              </span>
            </p>
            <div className="coin-read flex flex-1 flex-col">
              <CoinRead
                chart={chart}
                checking={checking}
                lookAlikes={lookAlikes}
                now={now}
                token={token}
              />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3.5 grid shrink-0 grid-cols-[56px_1fr_1fr] gap-2">
        <CopyButton address={token.address} key={coin} stage={token.stage} />
        <BigButton
          className="bg-key px-2 max-[380px]:text-base"
          disabled={!routed}
          onClick={() => onChart(token)}
        >
          {t('memecoins.preview.openChart')}
        </BigButton>
        <BigButton
          className="px-2 max-[380px]:text-base"
          disabled={!routed}
          onClick={() => onTrade(token)}
          tone="solid"
        >
          {t('memecoins.preview.trade')}
        </BigButton>
      </div>
    </section>
  )
})

const NO_CHART = { state: 'none' } as const

/**
 * The height of the longest read in the list, and nothing else: the head of
 * the sheet stays where it is from one coin to the next.
 */
const Room = memo(function Room({ token }: { token: LaunchpadToken }) {
  const lookAlikes = useLookAlikes(token)
  return (
    <div aria-hidden className="invisible pt-[30px] [grid-area:1/1]" inert>
      <div className="coin-read">
        <CoinRead
          chart={NO_CHART}
          checking={false}
          lookAlikes={lookAlikes}
          now={0}
          token={token}
        />
      </div>
    </div>
  )
})

function CopyButton({
  address,
  stage,
}: {
  address: string
  stage: LaunchpadToken['stage']
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(0)
  useEffect(() => {
    if (copied === 0) return
    const timer = setTimeout(() => setCopied(0), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <IconButton
      className="size-14 rounded-2xl bg-key"
      icon={copied ? Check : Copy}
      label={t(
        copied ? 'memecoins.preview.copied' : 'memecoins.preview.copyAddress',
      )}
      onClick={() => {
        haptic('selection')
        void copyCoinAddress(address, stage, 'mobile').then((done) => {
          if (done) setCopied((n) => n + 1)
        })
      }}
    />
  )
}
