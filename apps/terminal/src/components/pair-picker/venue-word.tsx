// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The exchange in a sentence, or on a chip of its own. */
import { useTranslation } from 'react-i18next'

import type { ReactNode } from 'react'
import { AccountLogo } from '@/components/accounts/account-look'
import { AskFinder } from '@/components/chrome/ask-finder'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'

/** A chain is there twice when both its tokens and its NFTs are. */
const once = <TVenue extends { value: string }>(
  venues: ReadonlyArray<TVenue>,
): Array<TVenue> =>
  [
    ...new Map(
      [...venues].reverse().map((venue) => [venue.value, venue]),
    ).values(),
  ].reverse()

export function VenueWord({
  market,
  venues,
  chip,
  onChange,
}: {
  market: string
  venues: ReadonlyArray<{ value: string; label: string; desktopOnly?: boolean }>
  /** Outside a sentence: what the chip shows. */
  chip?: ReactNode
  onChange: (market: string) => void
}) {
  const { t } = useTranslation()
  const askForDesktop = useDesktopCtaStore((s) => s.open)
  return (
    <AskFinder
      label={t('botsPage.venue')}
      word={venues.find((venue) => venue.value === market)?.label ?? market}
      value={market}
      inline
      chip={chip}
      groups={[
        {
          label: t('botsPage.venue'),
          rows: once(venues).map((venue) => ({
            value: venue.value,
            label: venue.label,
            icon: <AccountLogo kind="exchange" venue={venue.value} size={28} />,
            ...(venue.desktopOnly
              ? {
                  instead: {
                    text: t('botsPage.write.needsDesktop'),
                    onPress: () => askForDesktop('venues'),
                  },
                }
              : {}),
          })),
        },
      ]}
      placeholder={t('botsPage.write.searchVenues')}
      none={t('botsPage.write.noVenue')}
      onChange={onChange}
    />
  )
}
