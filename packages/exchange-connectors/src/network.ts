// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * How the library reaches the internet. It never does so by itself: an app
 * hands in a `Network`, because a desktop app goes out through its own client,
 * a test through a recording, and a server through a proxy.
 */

import { wakeMonitor } from './core/wake'
import type { WakeSource } from './core/wake'

export type SocketMessage = string | ArrayBuffer

export type SocketEvents = {
  onMessage: (data: SocketMessage) => void
  onOpen?: () => void
  onClose?: (code: number, reason: string) => void
  onError?: (error: unknown) => void
}

export interface SocketConnection {
  send: (data: string) => void
  close: () => void
}

/** Settles once the connection is open, and rejects when it does not open. */
export type SocketConnect = (
  url: string,
  events: SocketEvents,
) => Promise<SocketConnection>

export type Network = {
  fetch: (url: string, init: RequestInit) => Promise<Response>
  connect: SocketConnect
  /** Says when a computer has slept or came back online. Null for none. */
  wake?: WakeSource | null
  /** True for a web page, which only reads answers it is allowed to read. */
  isWebPage?: boolean
}

const OPEN_TIMEOUT_MS = 10_000

/** What a browser, Bun, Deno or Node 22 and later have built in. */
export const webNetwork: Network = {
  fetch: (url, init) => globalThis.fetch(url, init),
  connect: (url, events) =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(url)
      socket.binaryType = 'arraybuffer'
      let settled = false
      const fail = (reason: string) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error(reason))
      }
      const timer = setTimeout(() => {
        fail(`No answer from ${url}`)
        socket.close()
      }, OPEN_TIMEOUT_MS)
      socket.onopen = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        events.onOpen?.()
        resolve({
          send: (data) => {
            if (socket.readyState === WebSocket.OPEN) socket.send(data)
          },
          close: () => socket.close(),
        })
      }
      socket.onmessage = (event) =>
        events.onMessage(event.data as SocketMessage)
      socket.onclose = (event) => {
        fail(`${url} closed before it opened (${event.code})`)
        events.onClose?.(event.code, event.reason)
      }
      socket.onerror = (event) => events.onError?.(event)
    }),
  wake: wakeMonitor,
  isWebPage: typeof document !== 'undefined',
}
