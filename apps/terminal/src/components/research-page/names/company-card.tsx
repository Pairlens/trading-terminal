// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A company without a price here, mostly because no broker is connected: how
 * large it is, what it sells and keeps, and where its price stood in a year.
 */
import { useTranslation } from 'react-i18next'
import { stockSector } from '@pairlens/plugins/catalog'

import { Facts, Foot, Head, Well } from '@/components/movers-preview/kit'
import {
  Business,
  CompanyWaiting,
} from '@/components/movers-preview/company-business'
import {
  YearRange,
  profitOf,
  reportOf,
} from '@/components/movers-preview/company-year'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useCompanyOverview } from '@/hooks/use-equity-fundamentals'
import { STAYING_MS, useRested } from '@/hooks/use-mover-preview'
import {
  formatCompactMoney,
  formatSectorLabel,
} from '@/lib/equities/company-format'
import { roughPrice } from '@/lib/movers-preview/company'
import { isFund } from '@/lib/research/kinds'

export function CompanyCard({
  connected,
  market,
  name,
  symbol,
}: {
  /** There is a broker, and its price is on the way or nowhere to be had. */
  connected: boolean
  /** Where its chart opens. */
  market: string
  name: string
  symbol: string
}) {
  const { t, i18n } = useTranslation()
  const fund = isFund(symbol, name)
  const staying = useRested(symbol, STAYING_MS)
  const {
    data: company,
    isLoading,
    unavailable,
  } = useCompanyOverview(symbol, staying && !fund)
  const facts = company?.fundamentals ?? null
  const sector = stockSector(symbol)
  const worth = formatCompactMoney(facts?.marketCap ?? null, facts?.currency)
  const waiting = !fund && !company && (isLoading || !unavailable)

  return (
    <>
      <Head
        aside={worth ? t('company.marketCap') : undefined}
        name={name}
        picture={
          <PairAvatar
            assetClass="stocks"
            base={symbol}
            className="size-16 rounded-[16px] text-base"
          />
        }
        sub={
          fund
            ? t('movers.preview.stock.fund')
            : sector
              ? t(`markets.sector.${sector}`)
              : formatSectorLabel(facts?.industry ?? facts?.sector ?? null)
        }
        value={worth ?? symbol}
      />
      {waiting && <CompanyWaiting />}
      {facts && <Business facts={facts} />}
      {facts && (
        <Well
          note={
            facts.week52Low && facts.week52High
              ? t('movers.preview.stock.lowAndHigh')
              : undefined
          }
          title={t('movers.preview.stock.year')}
        >
          <YearRange facts={facts} price={roughPrice(facts)} />
          <Facts
            facts={[
              reportOf(t, company?.nextEarnings ?? null, i18n.language),
              profitOf(t, facts),
            ]}
          />
        </Well>
      )}
      {connected ? null : (
        <p className="mt-2.5 leading-[1.35] text-quiet">
          {t('researchPage.names.noBroker')}
        </p>
      )}
      <Foot market={market} watch={{ cls: 'stocks', id: symbol }} />
    </>
  )
}
