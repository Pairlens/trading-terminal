// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The ways to open an account somewhere you have none yet. */
import { useTranslation } from 'react-i18next'
import { ArrowRight, ArrowUpRight } from 'lucide-react'

import { AFFILIATE_VENUE_MAP } from '@pairlens/shared/affiliates'
import { Button } from '@pairlens/ui/components/ui/button'

import { AccountLogo } from './account-look'
import { track } from '@/lib/analytics-events'
import { useAffiliateLinks } from '@/hooks/use-affiliate-links'

export type OpenableVenue = { market: string; url: string }

/** How many venues the strip names before "See all venues". */
const STRIP_VENUES = 4

/**
 * Venues the user could open an account with: connector-backed, affiliate
 * catalog members, minus venues they already hold credentials for.
 */
export function useOpenableVenues(
  markets: Array<string>,
  connectedMarkets?: ReadonlySet<string>,
): Array<OpenableVenue> {
  const { getSignupUrl } = useAffiliateLinks()
  return markets
    .filter((m) => m in AFFILIATE_VENUE_MAP && !connectedMarkets?.has(m))
    .map((market) => ({ market, url: getSignupUrl(market) }))
    .filter((v): v is OpenableVenue => Boolean(v.url))
}

/**
 * One-line helper on the wizard's credentials step: the moment a user realizes
 * they don't have API keys is the moment they may not have an account at all.
 */
export function CreateAccountHint({
  market,
  label,
}: {
  market: string
  label: string
}) {
  const { t } = useTranslation()
  const { getSignupUrl } = useAffiliateLinks()
  const url = getSignupUrl(market)
  if (!url) return null

  return (
    <p className="text-[13px] leading-[1.4] text-quiet">
      {t('accounts.newTo', { exchange: label })}{' '}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track('affiliate_link_clicked', { venue: market })}
        className="inline-flex items-center gap-0.5 font-medium text-foreground underline decoration-(--quiet)/50 underline-offset-2 hover:decoration-foreground"
      >
        {t('accounts.createAccountLink')}
        <ArrowUpRight className="size-3" aria-hidden />
      </a>{' '}
      {t('accounts.createAccountThen')}
    </p>
  )
}

/** A few venues to sign up with, each one straight to its own page. */
export function OpenAccountStrip({
  venues,
  onSeeAll,
}: {
  venues: Array<OpenableVenue>
  onSeeAll: () => void
}) {
  const { t } = useTranslation()
  if (venues.length === 0) return null

  return (
    <section className="@container shrink-0">
      <div className="flex flex-wrap items-center gap-2.5 rounded-board bg-card py-3.5 pr-4 pl-5 @min-[900px]:flex-nowrap">
        <h2 className="mr-auto pr-5 font-display text-[19px] leading-tight font-semibold tracking-[-0.04em] @min-[900px]:mr-0">
          {t('accounts.openAccountShelfTitle')}
        </h2>
        <ul className="order-1 grid w-full grid-cols-2 gap-2.5 @min-[900px]:order-none @min-[900px]:flex @min-[900px]:flex-1">
          {venues.slice(0, STRIP_VENUES).map(({ market, url }) => (
            <li key={market} className="min-w-0 flex-1">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  track('affiliate_link_clicked', { venue: market })
                }
                className="flex h-14 items-center gap-[11px] rounded-xl bg-well pr-3.5 pl-[9px] font-display text-base font-semibold tracking-[-0.03em] outline-hidden transition-[background-color,translate] hover:-translate-y-0.5 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring active:translate-y-px"
              >
                <AccountLogo kind="exchange" venue={market} size={38} />
                <span className="truncate">
                  {AFFILIATE_VENUE_MAP[market].label}
                </span>
                <ArrowUpRight
                  className="ml-auto size-[17px] shrink-0 text-quiet"
                  aria-hidden
                />
              </a>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="lg" onClick={onSeeAll}>
          {t('accounts.seeAllVenues')}
          <ArrowRight className="size-[17px]" aria-hidden />
        </Button>
      </div>
      <p className="px-1 pt-2.5 text-[12.5px] text-quiet">
        {t('accounts.affiliateDisclosure')}
      </p>
    </section>
  )
}
