// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
export { createExchange } from './core/exchange'
export { webNetwork } from './network'
export { contractsInCoins, fitPrice, fitSize } from './fit'
export { ExchangeError, isExchangeError, mayPass } from './errors'
export { SPAN_MS } from './format'
export type {
  Exchange,
  ExchangeOptions,
  KeptMarkets,
  MarketLike,
  MarketName,
  OutcomeName,
  Stop,
} from './core/exchange'
export type { Account, CancelAnswer, OrderAnswer } from './core/account'
export type { Rounding } from './fit'
export type { StreamState } from './core/watch'
export type { TroubleKind } from './errors'
export type { ExchangeFile } from './format'
export type {
  Network,
  SocketConnect,
  SocketConnection,
  SocketEvents,
  SocketMessage,
} from './network'
export type * from './types'
