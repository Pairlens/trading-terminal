// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every window of connecting an account, with the vault's own in between.
 *
 * The Accounts page and the phone's connect overlay both mount this and
 * nothing else, so a gate in front of a key cannot end up on one of them and
 * not on the other.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useNavigate } from '@tanstack/react-router'

import { AddCredentialPicker } from './add-credential-picker'
import { AddCryptoWalletDialog } from './add-crypto-wallet-dialog'
import { ConnectWizard } from './connect-wizard'
import { ConnectedCard } from './connected-card'
import type { RefObject } from 'react'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { ConnectFlow } from '@/hooks/use-connect-wizard-state'
import { VaultEnrollmentDialog } from '@/components/security/vault-enrollment-dialog'
import { VaultPasskeyNudgeDialog } from '@/components/security/vault-passkey-nudge-dialog'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { tradeRefFor } from '@/lib/accounts/account-links'
import { chartLinkProps } from '@/lib/market-ref/link'
import { useRecentPairs } from '@/lib/recent-tickers'
import { useCredentialsStore } from '@/stores/credentials-store'

export function ConnectDialogs({
  flow,
  onSeeAccount,
  onTrade,
  here,
}: {
  flow: ConnectFlow
  /** Show the account that was just connected, where there is a page for it. */
  onSeeAccount?: (id: string) => void
  /** Go to a market of its venue. By address, unless the caller knows better. */
  onTrade?: (ref: MarketRef | null) => void
  /** The market on screen behind the windows, where there is one. */
  here?: MarketRef
}) {
  const navigate = useNavigate()
  const [recents] = useRecentPairs()
  const {
    connected,
    closeWizard,
    closeWallet,
    showForm,
    showCryptoForm,
    passkeyNudgeVenue,
    setPasskeyNudgeVenue,
  } = flow
  const paper = useCredentialsStore((s) =>
    s.credentials.some((c) => c.id === connected?.id && c.mode === 'paper'),
  )

  /**
   * The passkey offer comes after the finished card, never before the save:
   * a security prompt in front of Save is how people abandon connecting.
   * Leaving for a chart waits for its answer.
   */
  const offering = passkeyNudgeVenue !== null && !showForm && !showCryptoForm
  const next = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (offering || showForm || showCryptoForm) return
    const go = next.current
    next.current = null
    go?.()
  }, [offering, showForm, showCryptoForm])

  const leave = useCallback(
    (then: () => void) => {
      next.current = then
      closeWizard(false)
      closeWallet(false)
    },
    [closeWizard, closeWallet],
  )

  const finished = (from: RefObject<Element | null>, again: () => void) =>
    connected && (
      <ConnectedCard
        key={connected.id}
        connected={connected}
        paper={paper}
        from={from}
        onAnother={again}
        onSee={onSeeAccount && (() => leave(() => onSeeAccount(connected.id)))}
        onStart={() => {
          const ref = tradeRefFor(
            connected,
            here ? [here, ...recents] : recents,
          )
          leave(() => {
            if (onTrade) onTrade(ref)
            else void navigate(ref ? chartLinkProps(ref) : { to: '/' })
          })
        }}
      />
    )

  return (
    <>
      <AddCredentialPicker flow={flow} />
      <ConnectWizard flow={flow} renderFinished={finished} />
      <AddCryptoWalletDialog flow={flow} renderFinished={finished} />

      <VaultEnrollmentDialog
        open={flow.enrollOpen}
        onOpenChange={flow.setEnrollOpen}
        onEnrolled={flow.resumePending}
      />
      {/* A sealed vault is a locked door, not a failed save: unlocking resumes
          the submit that hit it, with the form still filled in. */}
      <VaultUnlockDialog
        open={flow.unlockOpen}
        onOpenChange={flow.setUnlockOpen}
        onUnlocked={flow.resumePending}
      />
      <VaultPasskeyNudgeDialog
        open={offering}
        onOpenChange={(open) => {
          if (!open) setPasskeyNudgeVenue(null)
        }}
        venueLabel={passkeyNudgeVenue ?? ''}
      />
    </>
  )
}
