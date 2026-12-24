// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { KeyRound, Plug, Plus, Shield, Wallet } from 'lucide-react'

import type { WalletChain } from '@pairlens/market-engine/adapter'
import type { NoticeTile } from '@/components/panes/pane-notice'
import {
  NoticeTiles,
  PaneNotice,
  paneNoticeButton,
} from '@/components/panes/pane-notice'
import { KeySecurityDialog } from '@/components/security/key-security-dialog'
import {
  chainBrand,
  chainPosterSrc,
  venuePosterSrc,
} from '@/components/accounts/venue-art'

/** The venue's own mark, or the chain's monogram on its official tint. */
export function venueTile(market: string, chain?: WalletChain): NoticeTile {
  const poster = chain ? chainPosterSrc(chain) : venuePosterSrc(market)
  if (poster) return { src: poster }
  if (!chain) return { fill: 'bg-cream', icon: Plug }
  const brand = chainBrand(chain)
  return {
    node: (
      <span
        className="flex size-full items-center justify-center font-display text-xl font-semibold text-white"
        style={{ background: brand.tint }}
      >
        {brand.mono}
      </span>
    ),
  }
}

/**
 * What the trade panel shows when it cannot place an order: the venue is
 * selected but nothing can sign for it (no API keys for the exchange, no wallet
 * for the chain), or the connector is data-only.
 *
 * It stands where the ticket would, rather than over a blurred one. A blurred
 * form reads as something broken or paid for, and the panel already says what
 * it is in its title. The button deep-links into the venue's own connect flow
 * on the Accounts page instead of dropping the user on a page where they have
 * to find the venue again.
 */
export function TradeConnectGate({
  market,
  venueLabel,
  chain,
  readOnly = false,
}: {
  market: string
  /**
   * Exchange or broker name, or the chain name for a DEX venue. Leave it empty
   * where the trade does not settle on the wallet's own chain: Polymarket takes
   * an Ethereum wallet and settles on Polygon.
   */
  venueLabel: string
  /** Set for DEX venues — they sign with a chain wallet, not API keys. */
  chain?: WalletChain
  /** The connector streams prices but cannot route orders. */
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  const [securityOpen, setSecurityOpen] = useState(false)
  const isDex = chain != null

  if (readOnly) {
    return (
      <PaneNotice
        art={
          <NoticeTiles
            a={venueTile(market, chain)}
            b={{ fill: 'bg-raised text-foreground', icon: Shield }}
          />
        }
        body={t('terminal.wallet.gateNoTrading')}
        title={venueLabel}
      />
    )
  }

  return (
    <>
      <PaneNotice
        art={
          <NoticeTiles
            a={venueTile(market, chain)}
            b={{
              fill: 'bg-(--section-accounts)',
              icon: isDex ? Plus : KeyRound,
            }}
          />
        }
        keep={
          // The claim is clickable. Telling someone their keys are safe and
          // giving them no way to ask "how?" is the part that reads as a
          // slogan; the same explainer the Accounts badge opens is one tap
          // away right where they are being asked to hand over an API key.
          <button
            type="button"
            onClick={() => setSecurityOpen(true)}
            aria-label={t('accounts.localOnly.badgeAria')}
            className="flex cursor-pointer items-center gap-1.5 rounded-sm text-left underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Shield className="size-3.5 shrink-0" />
            {t('accounts.storedSecurely')}
          </button>
        }
        title={
          isDex
            ? venueLabel
              ? t('terminal.wallet.connectHintWallet', { chain: venueLabel })
              : t('terminal.wallet.connectHintWalletAny')
            : t('terminal.wallet.connectHintAccount', { venue: venueLabel })
        }
      >
        <Link
          to="/accounts"
          search={isDex ? { connectChain: chain } : { connect: market }}
          {...paneNoticeButton()}
        >
          <Wallet strokeWidth={2} />
          {isDex
            ? t('terminal.wallet.connectWallet')
            : t('terminal.wallet.connectAccount')}
        </Link>
      </PaneNotice>

      <KeySecurityDialog open={securityOpen} onOpenChange={setSecurityOpen} />
    </>
  )
}
