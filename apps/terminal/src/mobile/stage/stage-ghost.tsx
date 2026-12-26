// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The phone while its connectors start: the market you opened, by name, and a
 * chart that has not happened yet.
 *
 * Every block stands where the real one will be (the same classes place it),
 * so the start is a picture filling in and not two screens. What is not known
 * is not drawn: no price, no venue, no direction. The candles are all of one
 * quiet colour and rise and fall together with nothing to say.
 */
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { isTokenAddress } from '@pairlens/shared/market-ref'
import { InstallStrip, useInstallBanner } from '../install/install-banner'
import { MobileTabBar } from '../primitives/mobile-tab-bar'
import type { CSSProperties } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'

/** Body heights, as shares of the plot, and where each one stands. */
const CANDLES = [
  [18, 30],
  [12, 41],
  [22, 38],
  [9, 52],
  [15, 47],
  [26, 34],
  [11, 30],
  [19, 22],
  [8, 33],
  [24, 28],
  [13, 45],
  [17, 50],
  [28, 42],
  [10, 60],
  [14, 56],
] as const

const STAY = () => {}

/** `BTC-USDT-USDT` is written `BTC-USDT`; an address or an id is not a name. */
function nameOf(cls: InstrumentClass, id: string): string | null {
  if (cls === 'prediction') return null
  const [base, quote] = id.split('-')
  if (!base || isTokenAddress(base)) return null
  return quote ? `${base}-${quote}` : base
}

export const StageGhost = memo(function StageGhost({
  cls,
  id,
}: {
  cls: InstrumentClass
  id: string
}) {
  const { t } = useTranslation()
  const visual = assetClassVisual(cls)
  const Icon = assetClassIcon(cls)
  const { up } = useInstallBanner()

  return (
    <div
      aria-busy
      className="pl-mobile-root relative h-svh w-full overflow-hidden bg-background"
      data-banner={up ? '' : undefined}
      inert
    >
      <InstallStrip up={up} />
      <div className="pl-top">
        <div
          className={cn(
            'pl-top-chip max-w-[46%] min-w-0 shrink-0',
            visual.fill,
          )}
        >
          <Icon aria-hidden className="size-[22px] shrink-0" />
          <span className="min-w-0 truncate pr-1">
            {nameOf(cls, id) ?? t(visual.nameKey)}
          </span>
        </div>
        <div className="pl-top-chip min-w-0 flex-1 font-normal text-muted-foreground">
          {t('mobile.shell.live.connecting')}
        </div>
        <div className="pl-top-chip w-[46px] shrink-0" />
      </div>
      <div className="pl-ghost">
        <div className="pl-ghost-price" />
        <div className="pl-ghost-line" />
        <div className="pl-ghost-plot">
          {CANDLES.map(([body, from], i) => (
            <i
              key={i}
              style={
                {
                  '--body': `${body}%`,
                  '--from': `${from}%`,
                  '--i': i,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>
      <MobileTabBar active="chart" onChange={STAY} />
    </div>
  )
})
