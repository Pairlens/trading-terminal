// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend exchange, for a connector of our own library that runs whole.
 *
 * It answers a question with what it was told to answer, by its path. One it
 * was told nothing about fails the test, except something that is sent: that
 * comes back with a refusal that says it was read and not sent.
 */
import type { WireMessage } from './order-wire'
import type { Network } from '@pairlens/fast-exchange-connectors'

type Fields = Record<string, any>
export type Question = {
  host: string
  path: string
  method: string
  headers: Record<string, string>
  query: Fields
  body: any
}
export type ExchangeAnswer = object | ((asked: Question) => unknown)

const readFrame = (text: string): unknown =>
  text.startsWith('{') ? JSON.parse(text) : text

export function fakeExchange({
  answers: told,
  notSent,
  prefix = '',
}: {
  answers: Record<string, ExchangeAnswer>
  /** Its way to refuse an order. */
  notSent: () => object
  /** What every path begins with, and no key of `answers`. */
  prefix?: string
}) {
  /** What it will say from now on. A function that throws loses the answer. */
  const answers = { ...told }
  const asked: Array<Question> = []
  /** What changes something, as it left. */
  const sent: Array<WireMessage> = []
  const sockets: Array<{
    url: string
    says: (frame: object | string) => void
    drops: () => void
    sent: Array<any>
  }> = []

  const network: Network = {
    fetch: async (url, { method = 'GET', headers = {}, body }) => {
      const { host, pathname, searchParams } = new URL(url)
      const question: Question = {
        host,
        path: pathname.replace(prefix, ''),
        method,
        headers: Object.fromEntries(
          Object.entries(headers as Record<string, string>).map(
            ([name, value]) => [name.toLowerCase(), value],
          ),
        ),
        query: Object.fromEntries(searchParams),
        body: body ? JSON.parse(String(body)) : undefined,
      }
      asked.push(question)
      const isRead = method === 'GET'
      if (!isRead) {
        sent.push({
          via: 'rest',
          host,
          path: pathname,
          headers: question.headers,
          body: question.body ?? question.query,
        })
      }
      const known: ExchangeAnswer | undefined = answers[question.path]
      if (!known && isRead) {
        throw new Error(`nobody wrote down '${question.path}'`)
      }
      const answer =
        (typeof known === 'function' ? await known(question) : known) ??
        notSent()
      return answer instanceof Response ? answer.clone() : Response.json(answer)
    },
    connect: async (url, events) => {
      const socket = {
        url,
        says: (frame: object | string) =>
          events.onMessage(
            typeof frame === 'string' ? frame : JSON.stringify(frame),
          ),
        drops: () => events.onClose?.(1006, 'gone'),
        sent: [] as Array<any>,
      }
      sockets.push(socket)
      events.onOpen?.()
      return {
        send: (frame) => {
          socket.sent.push(readFrame(String(frame)))
        },
        close: () => {},
      }
    },
  }
  return { asked, sent, network, sockets, answers }
}
