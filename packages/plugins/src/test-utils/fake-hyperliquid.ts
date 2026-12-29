// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Hyperliquid, for a connector that runs whole.
 *
 * It answers questions with what it was told to answer, by their `type`. An
 * order comes back with a refusal that says it was read and not sent, unless a
 * test says otherwise under 'order'.
 */
import { READ_NOT_SENT, WIRE_PRICE } from './order-wire'
import type { WireMessage } from './order-wire'
import type { Network } from '@pairlens/fast-exchange-connectors'

/** Made up, both of them. The key signs, and belongs to another address. */
export const HYPERLIQUID_ACCOUNT = {
  apiKey: '0x00000000000000000000000000000000000000aa',
  apiSecret: `0x${'4c'.repeat(32)}`,
}

type Said = Record<string, any>
export type Answer = object | ((said: Said, host: string) => unknown)

const level = (px: number) => [{ px: String(px), sz: '100', n: 1 }]
const refusal = (response: string) => ({ status: 'err', response })

const ANSWERS: Record<string, Answer> = {
  meta: { universe: [{ name: 'BTC', szDecimals: 5, maxLeverage: 40 }] },
  l2Book: {
    coin: 'BTC',
    time: 1,
    levels: [level(WIRE_PRICE - 1), level(WIRE_PRICE + 1)],
  },
  // One bar, just closed at the price everything here costs.
  candleSnapshot: () => {
    const t = Date.now() - 60_000
    const px = String(WIRE_PRICE)
    return [
      {
        t,
        T: t + 59_999,
        s: 'BTC',
        i: '1m',
        o: px,
        h: px,
        l: px,
        c: px,
        v: '1',
        n: 1,
      },
    ]
  },
  // What the account has before anybody sets it.
  activeAssetData: { leverage: { type: 'cross', value: 1 } },
  updateLeverage: { status: 'ok', response: { type: 'default' } },
}

export function fakeHyperliquid(over: Record<string, Answer> = {}) {
  /** What it will say from now on. A function that throws loses the answer. */
  const answers: Record<string, Answer> = { ...ANSWERS, ...over }
  /** Every question, and what was signed, in order. */
  const asked: Array<Said> = []
  /** What was signed, as it left. */
  const sent: Array<WireMessage> = []
  const sockets: Array<{
    says: (frame: object) => void
    drops: () => void
    sent: Array<Said>
  }> = []

  const network: Network = {
    fetch: async (url, { headers, body }) => {
      const { host, pathname } = new URL(url)
      const said = JSON.parse(String(body)) as Said
      const isSigned = pathname === '/exchange'
      const question: Said = isSigned ? said['action'] : said
      asked.push(question)
      if (isSigned) {
        const names = Object.entries(headers as Record<string, string>)
        sent.push({
          via: 'rest',
          host,
          path: pathname,
          headers: Object.fromEntries(
            names.map(([name, value]) => [name.toLowerCase(), value]),
          ),
          body: said,
        })
      }
      const type = String(question['type'])
      const known: Answer | undefined = answers[type]
      if (!known && !isSigned) throw new Error(`nobody wrote down '${type}'`)
      const answer =
        typeof known === 'function'
          ? await known(question, host)
          : (known ?? refusal(READ_NOT_SENT))
      return answer instanceof Response ? answer.clone() : Response.json(answer)
    },
    connect: async (_, events) => {
      const socket = {
        says: (frame: object) => events.onMessage(JSON.stringify(frame)),
        drops: () => events.onClose?.(1006, 'gone'),
        sent: [] as Array<Said>,
      }
      sockets.push(socket)
      events.onOpen?.()
      return {
        send: (frame) => void socket.sent.push(JSON.parse(String(frame))),
        close: () => {},
      }
    },
  }
  return { asked, sent, network, sockets, answers }
}
