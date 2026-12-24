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
 * `compact` follows the same rule as its sibling: the narrow panes leave the
 * button to a neighbour that has one, because four unlock buttons in one
 * workspace is noise. With no such neighbour on the board, the first of them
 * carries it (`useHushed`).
 *
 * `variant` is about the panel, not about how much to say. The notice measures
 * the room it gets and folds down to one line by itself, so a tall panel is
 * always filled. `row` is for a panel whose own content is one line: it asks
 * for a line's height and no more, and says "Connect" beside a sentence that
 * already names the venue.
 *
 * `says` replaces the sentence and the drawing for a panel that has something
 * better to say than "connect to see prices". Two panels on one board with the
 * same gate should not print the same paragraph twice.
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

import type { ReactNode } from 'react'
import type { NoticeTile } from '@/components/panes/pane-notice'
import { venuePosterSrc } from '@/components/accounts/venue-art'
import {
  NoticeKeyhole,
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
  paneNoticeButton,
} from '@/components/panes/pane-notice'
import { useHushed } from '@/components/panes/notice-voice'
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
  says,
}: {
  state: 'sealed' | 'missing'
  /** Venue id, for the `?connect=` deep link the CTA carries. */
  market: string
  venueLabel: string
  /** Leaves the button to a neighbour, when there is one. */
  compact?: boolean
  /**
   * `block` (default) fills the panel. `row` is for a panel one line tall, see
   * the note at the top.
   */
  variant?: 'block' | 'row'
  /** What this panel would show, in its own words, while no key is connected. */
  says?: { title: string; body: string; art?: ReactNode }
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
  const hushed = useHushed(`${state}:${market}`, compact)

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

  const own = sealed ? undefined : says
  const row = variant === 'row'
  const notice = (
    <PaneNotice
      art={
        sealed ? (
          <NoticeKeyhole />
        ) : (
          (own?.art ?? <NoticeTiles a={asking} b={missing} />)
        )
      }
      body={own?.body ?? t(copy.body, { venue: venueLabel })}
      hushed={hushed}
      row={row}
      title={own?.title ?? title}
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
            : row
              ? t('layout.paneCredentials.compactConnectAction')
              : t('layout.paneCredentials.connectAction', {
                  venue: venueLabel,
                })}
        </Link>
      )}
    </PaneNotice>
  )

  return (
    <>
      {row ? (
        <div className="flex h-full min-h-16 flex-col">{notice}</div>
      ) : (
        notice
      )}
      {!hushed && sealed && unlockDialog}
    </>
  )
}
