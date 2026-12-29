// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The socket session of our exchange library, on the connections of this app:
 * through Rust on the desktop, and the browser's own elsewhere.
 */

import { SocketSession } from '@pairlens/fast-exchange-connectors/core/session'
import { connectWs } from './ws-adapter'
import { wakeMonitor } from './wake-monitor'
import type {
  SocketSessionOptions,
  SubscriptionSpec,
} from '@pairlens/fast-exchange-connectors/core/session'
import type { SocketConnect } from '@pairlens/fast-exchange-connectors'

export type WsSessionConnect = SocketConnect
export type WsSubscriptionSpec<TState> = SubscriptionSpec<TState>
export type WsSessionOptions = Omit<SocketSessionOptions, 'connect'> & {
  /** Injectable for tests. Defaults to connectWs. */
  connect?: WsSessionConnect
}

export class ReconnectingWsSession extends SocketSession {
  constructor(opts: WsSessionOptions) {
    super({
      ...opts,
      connect: opts.connect ?? connectWs,
      wakeSource: opts.wakeSource === undefined ? wakeMonitor : opts.wakeSource,
    })
  }
}
