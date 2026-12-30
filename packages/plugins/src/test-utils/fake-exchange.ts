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

type FakeSocket = {
  url: string
  says: (frame: object | string) => void
  drops: () => void
  sent: Array<any>
}

const readFrame = (text: string): unknown =>
  text.startsWith('{') ? JSON.parse(text) : text

/** JSON, one thing or a list of them, or a form. */
const readBody = (body: string): unknown =>
  /^[[{]/.test(body)
    ? JSON.parse(body)
    : Object.fromEntries(new URLSearchParams(body))

export function fakeExchange({
  answers: told,
  notSent,
  prefix = '',
  isRead = ({ method }) => method === 'GET',
  greets,
  hears,
}: {
  answers: Record<string, ExchangeAnswer>
  /** Its way to refuse an order. */
  notSent: () => object
  /** What every path begins with, and no key of `answers`. */
  prefix?: string | RegExp
  /** Whether it is only asked, for one that is also asked with a POST. */
  isRead?: (question: Question) => boolean
  /** What it does when somebody connects, for one that speaks first. */
  greets?: (socket: FakeSocket) => void
  /**
   * What it does with something said on a connection. True for something that
   * changes an account, which is then in `sent` like any other.
   */
  hears?: (
    frame: any,
    socket: FakeSocket,
    answers: Record<string, ExchangeAnswer>,
  ) => boolean
}) {
  /** What it will say from now on. A function that throws loses the answer. */
  const answers = { ...told }
  const asked: Array<Question> = []
  /** What changes something, as it left. */
  const sent: Array<WireMessage> = []
  const sockets: Array<FakeSocket> = []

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
        body: body ? readBody(String(body)) : undefined,
      }
      asked.push(question)
      const isQuestion = isRead(question)
      if (!isQuestion) {
        sent.push({
          via: 'rest',
          host,
          path: pathname,
          headers: question.headers,
          body: question.body ?? question.query,
        })
      }
      const known: ExchangeAnswer | undefined = answers[question.path]
      if (!known && isQuestion) {
        throw new Error(`nobody wrote down '${question.path}'`)
      }
      const answer =
        (typeof known === 'function' ? await known(question) : known) ??
        notSent()
      return answer instanceof Response ? answer.clone() : Response.json(answer)
    },
    connect: async (url, events) => {
      const socket: FakeSocket = {
        url,
        says: (frame: object | string) =>
          events.onMessage(
            typeof frame === 'string' ? frame : JSON.stringify(frame),
          ),
        drops: () => events.onClose?.(1006, 'gone'),
        sent: [],
      }
      sockets.push(socket)
      events.onOpen?.()
      if (greets) queueMicrotask(() => greets(socket))
      return {
        send: (text) => {
          const frame = readFrame(String(text))
          socket.sent.push(frame)
          if (!hears?.(frame, socket, answers)) return
          const { host, pathname: path } = new URL(url)
          const body = frame as Fields
          sent.push({ via: 'socket', host, path, headers: {}, body })
        },
        close: () => {},
      }
    },
  }
  return { asked, sent, network, sockets, answers }
}
