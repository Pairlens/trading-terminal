// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The pair in the "New bot" sentence, or on a chip of its own. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { ReactNode } from 'react'
import { AskFinder } from '@/components/chrome/ask-finder'
import { usePairGroups } from '@/components/pair-picker/use-pair-groups'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'

export function PairWord({
  market,
  venue,
  pair,
  chip,
  onChange,
}: {
  market: string
  venue: string
  pair: string
  /** Outside a sentence: what the chip shows. */
  chip?: ReactNode
  onChange: (pair: string) => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const groups = usePairGroups(market, venue, query)
  const { name } = useInstrumentName(pair, market)
  return (
    <AskFinder
      label={t('botsPage.write.pair')}
      word={name || t('botsPage.write.pair')}
      value={pair}
      inline
      chip={chip}
      groups={groups}
      placeholder={t('botsPage.write.searchPairs', { venue })}
      none={t('botsPage.write.noPair', { venue })}
      onQuery={setQuery}
      onChange={onChange}
    />
  )
}
