// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'
import { ChevronDown, Wallet } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import { isNftChain } from '@pairlens/shared/nft-types'
import type { WalletChain } from '@pairlens/market-engine/adapter'
import {
  HEADER_CHIP,
  HEADER_CHIP_MUTED,
} from '@/components/chrome/header-chrome'
import { nftWalletChain } from '@/components/nft/nft-board-target'
import { useActiveWallet } from '@/lib/active-wallet-context'
import { useMarketData } from '@/lib/market-data-provider'
import { credentialsForMarket } from '@/lib/venues/credential-alias'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

type WalletSelectorProps = {
  market: string
  /** Where it stands: a chip on the ground, a well on a column. */
  className?: string
  /**
   * Keeps the account in step with the exchange: picks the only one there is,
   * and lets go of one that belongs elsewhere. The board has one of these, in
   * its header. The ones inside a panel only offer the choice.
   */
  leads?: boolean
}

/**
 * `WalletChain` is a lowercase id, and it was reaching the user raw — "Connect
 * a solana wallet". These are proper nouns; they read as a bug in every
 * language and worse in the ones that capitalize the noun beside them
 * ("solana-Wallet"). Not translated: chain names are the same everywhere.
 */
export const CHAIN_NAME: Record<WalletChain, string> = {
  solana: 'Solana',
  ethereum: 'Ethereum',
  bitcoin: 'Bitcoin',
}

/** In a narrow price header the mark is enough: the name of the instrument and
 *  its price keep the room. */
const LABEL = '@max-[820px]/price:sr-only'

export function WalletSelector({
  market,
  className,
  leads = true,
}: WalletSelectorProps) {
  const { t } = useTranslation()
  const { activeWallet, setActiveWallet } = useActiveWallet()
  const credentials = useCredentialsStore((s) => s.credentials)
  const credLoaded = useCredentialsStore((s) => s.loaded)
  const loadCreds = useCredentialsStore((s) => s.load)
  const wallets = useWalletsStore((s) => s.wallets)
  const walletsLoaded = useWalletsStore((s) => s.loaded)
  const loadWallets = useWalletsStore((s) => s.load)
  const { availableMarkets } = useMarketData()

  useEffect(() => {
    loadCreds()
    loadWallets()
  }, [loadCreds, loadWallets])

  const loaded = credLoaded && walletsLoaded

  // Determine if this market is DEX (needs crypto wallet) or CEX/broker
  // (needs credentials)
  const marketInfo = availableMarkets.find((m) => m.marketId === market)
  // Solana and Optimism collections live on chains no swap venue here is named
  // after, so the list has no entry for them. They still take a wallet.
  const walletChain =
    marketInfo?.walletChain ??
    (!marketInfo && isNftChain(market) ? nftWalletChain(market) : null)
  const isDex = walletChain != null
  const isBroker = marketInfo?.assetClasses.includes('stocks') ?? false

  // For DEX: show crypto wallets matching the chain
  // For CEX: show exchange credentials
  // Alias-resolved: a futures venue's account is its spot sibling's key.
  const marketCreds = isDex ? [] : credentialsForMarket(credentials, market)
  const chainWallets = isDex
    ? wallets.filter((w) => w.chain === walletChain)
    : []

  const items = isDex
    ? chainWallets.map((w) => ({
        id: w.id,
        label: w.label,
        sublabel: `${w.address.slice(0, 6)}...${w.address.slice(-4)}`,
        type: 'wallet' as const,
      }))
    : marketCreds.map((c) => ({
        id: c.id,
        label: c.label,
        sublabel: c.mode.toUpperCase(),
        mode: c.mode,
        type: 'credential' as const,
      }))

  // Auto-select when exactly one item for this market
  useEffect(() => {
    if (!leads || !loaded) return
    if (items.length === 1 && activeWallet?.walletId !== items[0].id) {
      setActiveWallet({
        walletId: items[0].id,
        market,
        type: items[0].type,
      })
    }
  }, [loaded, items.length, market]) // deps intentionally coarse: item/wallet identities omitted to avoid re-running per store update

  // Clear wallet if it no longer belongs to current market
  useEffect(() => {
    if (!leads || !loaded || !activeWallet) return
    if (activeWallet.market !== market) {
      const match = items.length === 1 ? items[0] : null
      setActiveWallet(
        match ? { walletId: match.id, market, type: match.type } : null,
      )
    }
  }, [market, loaded]) // runs on market switch only; items/activeWallet are read fresh, not reactive

  if (!loaded) return null

  if (items.length === 0) {
    // The chain/venue rides in as a placeholder rather than being glued to a
    // " wallet" / " account" suffix: that word order is English-only, and the
    // chain is not always known (an EVM connector with no wallet configured).
    const connectHint = walletChain
      ? t('terminal.wallet.connectHintWallet', {
          chain: CHAIN_NAME[walletChain],
        })
      : t('terminal.wallet.connectHintAccount', {
          // `CREDENTIAL_SCHEMAS` is keyed on the CREDENTIAL market, so a
          // venue that borrows another's key has no entry of its own and this
          // fell through to the shouted market id, 'BINANCE-FUTURES'.
          venue:
            CREDENTIAL_SCHEMAS[market]?.label ??
            marketInfo?.displayName ??
            market.toUpperCase(),
        })

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Link
              to="/accounts"
              search={
                walletChain
                  ? { connectChain: walletChain }
                  : { connect: market }
              }
              className={cn(HEADER_CHIP_MUTED, className)}
            />
          }
        >
          <Wallet className="size-[15px]" />
          <span className={LABEL}>
            {isDex
              ? t('terminal.wallet.connectWallet')
              : t('terminal.wallet.connectAccount')}
          </span>
        </TooltipTrigger>
        <TooltipContent>{connectHint}</TooltipContent>
      </Tooltip>
    )
  }

  const selected = items.find((i) => i.id === activeWallet?.walletId)

  // Paper money is cream, the colour of every action in the terminal that
  // moves none. Live is green, like every one that does.
  const modeBadge = (mode: string) => (
    <span
      className={cn(
        'inline-flex h-[18px] items-center rounded-[5px] px-1.5 text-[11px] font-semibold',
        mode === 'live'
          ? 'bg-up-wash text-up'
          : 'bg-solid text-solid-foreground',
      )}
    >
      {mode === 'live' ? t('terminal.modeLive') : t('terminal.modePaper')}
    </span>
  )

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <button type="button" className={cn(HEADER_CHIP, className)} />
              }
            />
          }
        >
          <Wallet className="size-[15px]" />
          {selected ? (
            <>
              <span className={cn('max-w-28 truncate', LABEL)}>
                {selected.label}
              </span>
              {'mode' in selected && selected.mode
                ? modeBadge(selected.mode)
                : null}
            </>
          ) : (
            <span className={cn('text-muted-foreground', LABEL)}>
              {isDex
                ? t('terminal.wallet.selectWallet')
                : t('terminal.wallet.selectAccount')}
            </span>
          )}
          <ChevronDown className="size-[13px] text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent>
          {selected
            ? selected.label
            : isDex
              ? t('terminal.wallet.selectWallet')
              : t('terminal.wallet.selectAccount')}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-auto min-w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {isDex
              ? t('terminal.wallet.groupWallet')
              : isBroker
                ? t('terminal.wallet.groupBroker')
                : t('terminal.wallet.groupExchange')}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={activeWallet?.walletId ?? ''}
          onValueChange={(walletId) => {
            const item = items.find((i) => i.id === walletId)
            if (item) {
              setActiveWallet({ walletId, market, type: item.type })
            }
          }}
        >
          {items.map((item) => (
            <DropdownMenuRadioItem
              key={item.id}
              value={item.id}
              className="whitespace-nowrap"
            >
              <span className="flex items-center gap-1.5">
                <span className="font-medium">{item.label}</span>
                {'mode' in item && item.mode ? (
                  modeBadge(item.mode)
                ) : (
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {item.sublabel}
                  </span>
                )}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
