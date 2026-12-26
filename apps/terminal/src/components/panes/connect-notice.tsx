// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A panel about your own account, before there is one: the exchanges it could
 * read, and the button.
 *
 * `PaneCredentialsRequired` is the one for a panel that waits for ONE venue.
 * This one is for a panel that reads every account of a kind, so it names no
 * venue in the button and draws several.
 *
 * A locked vault looks like "no accounts" to every store that reads it. Saying
 * "no account connected" to somebody with three of them is how people end up
 * connecting them again, so the lock is said first.
 */
import { KeyRound, LockKeyhole, Plug, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'

import type { NoticeTile } from '@/components/panes/pane-notice'
import { venuePosterSrc } from '@/components/accounts/venue-art'
import {
  NoticeKeyhole,
  NoticeMark,
  NoticePile,
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
  paneNoticeButton,
} from '@/components/panes/pane-notice'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

export function ConnectNotice({
  title,
  body,
  venues,
  connect,
}: {
  title: string
  body: string
  /** Market ids whose accounts this panel can read. */
  venues: ReadonlyArray<string>
  /** Opens the connect flow on this venue rather than on the list of them. */
  connect?: string
}) {
  const { t } = useTranslation()
  const sealedKeys = useCredentialsStore((s) => s.sealed)
  const sealedWallets = useWalletsStore((s) => s.sealed)
  const [unlockOpen, setUnlockOpen] = useState(false)

  if (sealedKeys || sealedWallets) {
    return (
      <>
        <PaneNotice
          art={<NoticeKeyhole />}
          body={t('accounts.vaultSealedBody')}
          title={t('accounts.sealedTitle')}
        >
          <PaneNoticeButton onClick={() => setUnlockOpen(true)}>
            <LockKeyhole strokeWidth={2} />
            {t('security.vault.sealedBannerAction')}
          </PaneNoticeButton>
        </PaneNotice>
        <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />
      </>
    )
  }

  return (
    <PaneNotice art={<VenueMarks venues={venues} />} body={body} title={title}>
      <Link to="/accounts" search={{ connect }} {...paneNoticeButton()}>
        <Plug />
        {t('terminal.wallet.connectAccount')}
      </Link>
    </PaneNotice>
  )
}

/** Two or more of them in a heap, one beside the key it is waiting for. */
function VenueMarks({ venues }: { venues: ReadonlyArray<string> }) {
  const marks = [
    ...new Set(venues.map(venuePosterSrc).filter((src) => src !== undefined)),
  ]
  if (marks.length > 2) {
    return (
      <NoticePile>
        {marks.map((src) => (
          <NoticeMark key={src} src={src} />
        ))}
      </NoticePile>
    )
  }
  const key: NoticeTile = { fill: 'bg-(--section-accounts)', icon: KeyRound }
  const [first, second] = marks.map((src): NoticeTile => ({ src }))
  return (
    <NoticeTiles
      a={marks.length > 0 ? first : { fill: 'bg-cream', icon: Wallet }}
      b={marks.length > 1 ? second : key}
    />
  )
}
