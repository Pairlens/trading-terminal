// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a card does when a person confirms the order on it: the assistant's
 * cards in the conversation, and the ones an outside agent asked for.
 */
import { assistantOrder } from './assistant-order'
import { accountForOrder, tradesFromWallet } from './order-account'
import type { TradeSource } from '@/lib/analytics-events'
import type { useMarketData } from '@/lib/market-data-provider'
import i18n from '@/lib/i18n'
import {
  isVaultEnrolled,
  isVaultUnlocked,
} from '@/lib/security/vault/vault-session'
import { useCredentialsStore } from '@/stores/credentials-store'

export type AssistantOrder = {
  market: string
  pair: string
  side: 'buy' | 'sell'
  type: 'market' | 'limit'
  /** Base asset amount, on a perp too. Contracts on a prediction venue. */
  size: number
  price?: number | null
  reason?: string | null
}

export type AssistantCancel = {
  orderId: string
  market: string
  pair: string
}

export type OrderOutcome = {
  success: boolean
  orderId?: string
  error?: string
}

export type AssistantOrderActions = {
  placeOrder: (
    order: AssistantOrder,
    mode: 'paper' | 'live',
  ) => Promise<OrderOutcome>
  cancelOrder: (cancel: AssistantCancel) => Promise<OrderOutcome>
}

type MarketData = ReturnType<typeof useMarketData>

const refused = (error: string): OrderOutcome => ({ success: false, error })

const saidBy = (err: unknown): OrderOutcome =>
  refused(err instanceof Error ? err.message : String(err))

/**
 * `unattended` skips the password before a trade, for orders whose person gave
 * it when they allowed them (`giveOk`). It skips nothing else.
 */
export function assistantOrderActions(
  marketData: () => MarketData,
  source: TradeSource,
  unattended = false,
): AssistantOrderActions {
  return {
    placeOrder: async (request, mode) => {
      const md = marketData()
      if (!md) return refused(i18n.t('copilot.tradingUnavailable'))
      // Sealed vault is checked BEFORE the credential lookup: the store
      // is empty because it could not read, not because nothing is
      // stored, and "add API keys" would be exactly the wrong advice.
      if (isVaultEnrolled() && !isVaultUnlocked()) {
        return refused(i18n.t('security.vault.orderBlocked'))
      }
      const venue =
        md.availableMarkets.find((info) => info.marketId === request.market)
          ?.displayName ?? request.market
      // `place_order` already refuses these. Cards from an older chat still
      // reach here.
      if (tradesFromWallet(md.availableMarkets, request.market)) {
        return refused(i18n.t('copilot.walletUseTicket', { market: venue }))
      }
      const account = accountForOrder(
        useCredentialsStore.getState().credentials,
        request.market,
        mode,
      )
      if (!account) {
        return refused(
          i18n.t(
            mode === 'live'
              ? 'copilot.noCredentialsForMarket'
              : 'copilot.noPaperAccount',
            { market: venue },
          ),
        )
      }
      const order = await assistantOrder(
        request,
        account,
        md.availableMarkets,
        source,
      )
      if (!order) {
        return refused(
          i18n.t('copilot.contractSizeUnknown', { pair: request.pair }),
        )
      }
      try {
        const { success, orderId, error } = await (
          unattended ? md.placeUnattendedOrder : md.placeOrder
        )(order)
        return { success, orderId, error }
      } catch (err) {
        return saidBy(err)
      }
    },
    cancelOrder: async ({ market, orderId, pair }) => {
      const md = marketData()
      if (!md) return refused(i18n.t('copilot.tradingUnavailable'))
      try {
        const { success, error } = await md.cancelOrder(market, orderId, pair)
        return { success, error }
      } catch (err) {
        return saidBy(err)
      }
    },
  }
}
