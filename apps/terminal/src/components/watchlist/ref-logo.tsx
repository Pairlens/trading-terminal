// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The mark of something on a watchlist, which is stored as a ref. */
import { cn } from '@pairlens/ui'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { Ref } from 'react'

import { PairLogo } from '@/components/pair-picker/pair-avatar'
import { baseOf } from '@/lib/research/subject'
import {
  isPredictionEventEntry,
  usePredictionPin,
} from '@/stores/prediction-directory-store'

/** A company, a question and a collection are drawn as what they are. */
const OWN_LOGO = new Set(['stocks', 'prediction', 'nft'])

export function RefLogo({
  of,
  className,
  ref,
}: {
  of: InstrumentRef
  className?: string
  ref?: Ref<HTMLSpanElement>
}) {
  const pinned = usePredictionPin(of.cls === 'prediction' ? of.id : '')
  return (
    <span ref={ref} className="flex shrink-0">
      <PairLogo
        base={baseOf({ market: '', ...of })}
        assetClass={OWN_LOGO.has(of.cls) ? of.cls : undefined}
        market={of.market}
        imageUrl={
          pinned && isPredictionEventEntry(pinned) ? pinned.imageUrl : null
        }
        className={cn('size-6 rounded-full text-[9px]', className)}
      />
    </span>
  )
}
