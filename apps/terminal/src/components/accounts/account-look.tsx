// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What an account looks like: the colour of its kind, and its venue's logo. */
import type { AccountKind } from '@/lib/accounts/account-values'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'
import { WALLET_SCHEMAS } from '@/stores/wallets-store'

/** Paper is cream whatever it is connected to: no money moves there. */
export const PAPER_FILL = 'bg-solid text-solid-foreground'

export const KIND_FILL: Record<AccountKind, string> = {
  exchange: 'bg-field-gold text-ink',
  wallet: 'bg-field-iris text-ink',
  broker: 'bg-field-green text-ink',
}

export const accountFill = (account: {
  kind: AccountKind
  paper: boolean
}): string => (account.paper ? PAPER_FILL : KIND_FILL[account.kind])

export function venueName(kind: AccountKind, venue: string): string {
  if (kind === 'wallet') {
    return WALLET_SCHEMAS[venue as keyof typeof WALLET_SCHEMAS]?.label ?? venue
  }
  return CREDENTIAL_SCHEMAS[venue]?.label ?? venue.toUpperCase()
}

/** The plugin that brings each chain's logo; Solana's is its own picture. */
const CHAIN_ICONS: Partial<Record<string, string>> = {
  solana: '/chains/solana.png',
}

export function AccountLogo({
  kind,
  venue,
  size,
  className,
}: {
  kind: AccountKind
  venue: string
  size?: number
  className?: string
}) {
  return (
    <PluginMark
      id={
        kind === 'wallet'
          ? CHAIN_ICONS[venue]
            ? venue
            : `${venue}-dex-connector`
          : `${venue}-market-connector`
      }
      icon={kind === 'wallet' ? CHAIN_ICONS[venue] : undefined}
      size={size}
      className={className}
    />
  )
}
