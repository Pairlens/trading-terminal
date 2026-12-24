// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a market pane shows when the venue has no public feed and the key that
 * would serve one is missing or locked away.
 *
 * Sibling of `PaneDataUnavailable`, and the split is deliberate: that one says
 * "this venue doesn't carry this pair", which no button of ours can fix, so it
 * offers other venues. This one says "we can't reach YOUR data", which one tap
 * does fix — so it carries the tap rather than sending the user to Settings to
 * work out what happened.
 *
 * `compact` follows the same rule as its sibling: the narrow panes state the
 * fact and stop, because the chart pane beside them already carries the CTA
 * and four unlock buttons in one workspace is noise, not helpfulness.
 *
 * `variant` is a different axis, and the discovery boards are why it exists.
 * A board is five panes and no chart, so three of them drawing the full notice
 * turns an honest state into a wall of the same paragraph. `compact` there is
 * one sentence and one button on a row, whatever height the panel has. It
 * supersedes the `compact` density flag when both are passed.
 *
 * `kind` picks WHICH truth is told. The default body says the venue publishes no
 * public price feed, which is the reason a chart, book or tape needs a key. An
 * account pane's reason is a different one — margin, positions and balances are
 * private on every venue, public feed or not — so telling it the price-feed
 * sentence is simply false there.
 */
import { KeyRound, LockKeyhole, Plug, Plus, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'

import type { NoticeTile } from '@/components/panes/pane-notice'
import { venuePosterSrc } from '@/components/accounts/venue-art'
import {
  NoticeKeyhole,
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
  paneNoticeButton,
} from '@/components/panes/pane-notice'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'

/**
 * The copy each pane kind gets, as whole literals so the i18n orphan audit can
 * see them.
 *
 * The sealed TITLE is shared on purpose: "Unlock to load {{venue}} data" is
 * accurate for a chart and for a margin gauge alike, and a second key would be
 * seventeen catalogs of the same sentence.
 */
const COPY = {
  market: {
    sealed: {
      title: 'layout.paneCredentials.sealedTitle',
      body: 'layout.paneCredentials.sealedDescription',
    },
    missing: {
      title: 'layout.paneCredentials.missingTitle',
      body: 'layout.paneCredentials.missingDescription',
    },
  },
  account: {
    sealed: {
      title: 'layout.paneCredentials.sealedTitle',
      body: 'layout.paneCredentials.accountSealedDescription',
    },
    missing: {
      title: 'layout.paneCredentials.accountMissingTitle',
      body: 'layout.paneCredentials.accountMissingDescription',
    },
  },
  wallet: {
    sealed: {
      title: 'layout.paneCredentials.sealedTitle',
      body: 'layout.paneCredentials.walletSealedDescription',
    },
    missing: {
      title: 'layout.paneCredentials.walletMissingTitle',
      body: 'layout.paneCredentials.walletMissingDescription',
    },
  },
} as const

export function PaneCredentialsRequired({
  state,
  market,
  venueLabel,
  compact = false,
  kind = 'market',
  variant = 'block',
}: {
  state: 'sealed' | 'missing'
  /** Venue id, for the `?connect=` deep link the CTA carries. */
  market: string
  venueLabel: string
  /** Narrow-pane layout: tighter type, no buttons. */
  compact?: boolean
  /**
   * `block` (default): the centred hero every pane shipped with. `compact`: one
   * line, one sentence and a small inline button, for a discovery board where
   * several panes share the same gate and no chart carries the CTA for them.
   */
  variant?: 'block' | 'compact'
  /**
   * `market` (default): the key is what streams prices. `account`: the key is
   * what reads balances, positions and orders, on a venue whose prices are
   * public — margin health, your position. `wallet`: the pane works with a
   * connected on-chain wallet — LP positions, fees, bridging — where the
   * price-feed sentence would promise a chart the pane never draws.
   */
  kind?: 'market' | 'account' | 'wallet'
}) {
  const { t } = useTranslation()
  const [unlockOpen, setUnlockOpen] = useState(false)

  const sealed = state === 'sealed'
  const copy = COPY[kind][state]
  const title = t(copy.title, { venue: venueLabel })

  // Mounted only by the pane that drew the button, so a workspace with five
  // market panes opens one dialog rather than racing five.
  const unlockDialog = (
    <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />
  )

  // Same deep link the trade ticket's connect gate uses, so it opens the wizard
  // ON this venue instead of a page where the user has to find it again. The
  // mobile route sync reads `?connect=` too, which is why this one component
  // serves both shells.
  const connect = { search: { connect: market }, to: '/accounts' } as const

  if (variant === 'compact') {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col justify-center">
        <div className="h-16">
          <PaneNotice row title={title}>
            {sealed ? (
              <PaneNoticeButton onClick={() => setUnlockOpen(true)}>
                {t('security.vault.sealedBannerAction')}
              </PaneNoticeButton>
            ) : (
              <Link {...connect} {...paneNoticeButton()}>
                {t('layout.paneCredentials.compactConnectAction')}
              </Link>
            )}
          </PaneNotice>
        </div>
        {sealed && unlockDialog}
      </div>
    )
  }

  // The venue's own mark beside what is missing, on the Accounts page's colour,
  // which is where the button leads.
  const mark = venuePosterSrc(market)
  const missing: NoticeTile = {
    fill: 'bg-(--section-accounts)',
    icon: kind === 'wallet' ? Plus : KeyRound,
  }
  const asking: NoticeTile =
    kind !== 'wallet' && mark
      ? { src: mark }
      : { fill: 'bg-cream', icon: kind === 'wallet' ? Wallet : Plug }

  return (
    <>
      <PaneNotice
        art={
          sealed ? <NoticeKeyhole /> : <NoticeTiles a={asking} b={missing} />
        }
        body={t(copy.body, { venue: venueLabel })}
        hushed={compact}
        title={title}
      >
        {sealed ? (
          <PaneNoticeButton onClick={() => setUnlockOpen(true)}>
            <LockKeyhole strokeWidth={2} />
            {t('security.vault.sealedBannerAction')}
          </PaneNoticeButton>
        ) : (
          <Link {...connect} {...paneNoticeButton()}>
            {kind === 'wallet' ? <Wallet /> : <Plug />}
            {kind === 'wallet'
              ? t('terminal.wallet.connectWallet')
              : t('layout.paneCredentials.connectAction', {
                  venue: venueLabel,
                })}
          </Link>
        )}
      </PaneNotice>
      {!compact && sealed && unlockDialog}
    </>
  )
}
