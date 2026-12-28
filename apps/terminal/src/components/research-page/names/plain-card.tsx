// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Something with a chart and little else to say: a small coin, a token. */
import { useTranslation } from 'react-i18next'
import { formatInstrumentRef } from '@pairlens/shared/market-ref'

import type { AskInstrument } from '@/lib/research/ask'
import {
  Foot,
  Head,
  Moves,
  PriceLine,
  useVenueName,
} from '@/components/movers-preview/kit'
import { InstrumentMark } from '@/components/research-page/thing'
import { useRested } from '@/hooks/use-mover-preview'
import { useSparkline } from '@/hooks/use-sparkline'
import { formatPrice } from '@/lib/format-price'
import { baseOf, priceUnit } from '@/lib/research/subject'

export function PlainCard({ one }: { one: AskInstrument }) {
  const { t } = useTranslation()
  const nameOf = useVenueName()
  const { ref, name } = one
  const { cls, id, market } = ref
  // Nobody trades a token at the exchange it is routed through: whoever knows
  // its pool draws its price.
  const token = cls === 'dex' || cls === 'memecoin'
  const { state, values } = useSparkline(
    market,
    id,
    useRested(formatInstrumentRef(ref)),
    undefined,
    token ? ANYBODY : undefined,
  )
  const last = values.at(-1)
  return (
    <>
      <Head
        aside={token ? undefined : `${baseOf(ref)}/${priceUnit(ref)}`}
        name={name}
        picture={<InstrumentMark of={one} size={64} />}
        sub={nameOf(market)}
        value={last === undefined ? '--' : formatPrice(last)}
      />
      <PriceLine
        label={t('movers.preview.lastDay')}
        none={t('movers.preview.noChart')}
        values={
          state === 'ready' ? values : state === 'loading' ? undefined : null
        }
      />
      <Moves
        moves={[
          {
            label: '24h',
            value: last && values[0] ? (last / values[0] - 1) * 100 : null,
          },
        ]}
      />
      <Foot market={market} watch={{ cls, id, market }} />
    </>
  )
}

const ANYBODY = { allowWildcardProvider: true }
