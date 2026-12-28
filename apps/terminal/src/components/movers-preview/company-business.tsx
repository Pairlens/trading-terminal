// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import type { CompanyFundamentals } from '@pairlens/shared/instrument-types'

import { Facts, Well } from '@/components/movers-preview/kit'
import {
  formatPercentFraction,
  formatSignedPercentFraction,
  summarizeAnalystRatings,
} from '@/lib/equities/company-format'

/**
 * How its sales go, what is left of them, and what analysts make of it. Not
 * what they come to: that is in the money the company reports in, so TSMC's
 * cannot be read beside a price in dollars.
 */
export function Business({ facts }: { facts: CompanyFundamentals }) {
  const { t } = useTranslation()
  const growth = formatSignedPercentFraction(facts.revenueGrowthYoy)
  const kept = formatPercentFraction(facts.profitMargin)
  const opinion = summarizeAnalystRatings(facts.analystRatings)
  if (!growth && !kept && !opinion) return null
  return (
    <Well title={t('movers.preview.stock.business')}>
      <Facts
        facts={[
          growth !== null && {
            label: t('movers.preview.stock.growth'),
            value: growth,
          },
          kept !== null && {
            label: t('movers.preview.stock.kept'),
            value: kept,
          },
          opinion !== null && {
            label: t('movers.preview.stock.analysts'),
            value: t('movers.preview.stock.sayBuy', {
              buy: opinion.buy,
              count: opinion.total,
            }),
          },
        ]}
      />
    </Well>
  )
}

/** This and its year, as tall as they come: nothing moves under a reader. */
export const CompanyWaiting = () => (
  <>
    <i className="peek-waiting mt-2 block h-[8.2em] rounded-[12px]" />
    <i className="peek-waiting mt-2 block h-[10.8em] rounded-[12px]" />
  </>
)
