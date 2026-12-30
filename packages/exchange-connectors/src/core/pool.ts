// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Every topic of one of an exchange's sockets, on as many connections as that
 * takes.
 *
 * A topic is asked for once, however many want it, and given back when the last
 * one leaves. What is asked for in the same moment goes out together, in frames
 * of the size the exchange takes and no faster than it allows: a board that
 * opens asks for dozens of things at once, and an exchange that is asked in
 * dozens of frames hangs up.
 */

import { ExchangeError, isExchangeError, mayPass } from '../errors'
import { gunzip, isGzip } from './inflate'
import { readJson } from './json'
import { createRequestLimiter } from './limiter'
import { SocketSession } from './session'
import type {
  Badge,
  Line,
  News,
  SocketAddress,
  SocketRule,
  Topic,
} from '../format'
import type { TroubleKind } from '../errors'
import type { Network, SocketMessage } from '../network'
import type { RequestLimiter } from './limiter'

/** How long a join waits for others to go along with it. */
const GATHER_MS = 10
const DEFAULT_PING_MS = 20_000
const READY_TIMEOUT_MS = 10_000
/** An address that could not be asked for again is asked for after this long. */
const ADDRESS_RETRY_MS = 60_000
/** The numbers below are for the files, which may give their topics some. */
const FIRST_NUMBER = 1_001

export type LineState =
  /** Connected, and the topic has been asked for. */
  | { is: 'asked' }
  /**
   * No connection. The next try is after this long, and `since` is when the
   * last word came in on the old one. 0 when there never was one.
   */
  | { is: 'waiting'; retryInMs: number; error: unknown; since: number }

/** News about a topic. */
export type Heard = Extract<News, { on: string }>

export type Listener = {
  hear: (news: Heard) => void
  line: (state: LineState) => void
}

export type PoolOptions = {
  exchange: string
  rule: SocketRule
  network: Network
  /** Works out the address, asking the exchange first where that is needed. */
  address: () => Promise<SocketAddress>
  /** Goes on with the address there is. See `SocketAddress.keep`. */
  keep?: (address: SocketAddress) => Promise<void>
  /** The frame that says whose connection it is, for an account. */
  signIn?: () => string
  /** The time between a ping and its answer. */
  onLatency?: (ms: number) => void
  /** Something that nobody waits for went wrong: a frame nobody could read. */
  onTrouble?: (error: ExchangeError) => void
}

/** One connection and what is asked of it. */
type Wire = {
  session: SocketSession
  topics: Map<string, Topic>
  join: Map<string, Topic>
  leave: Map<string, Topic>
  gathering: ReturnType<typeof setTimeout> | null
  /** All that is asked for goes out in a moment. See `SocketRule.replaces`. */
  replacing: boolean
  /** Counts connections, so a frame meant for the last one is not sent on this one. */
  turn: number
  line: Line
  pingMs: number
  /** Asks for the address again, where one runs out. */
  again: ReturnType<typeof setTimeout> | null
  address: SocketAddress | null
  /** The last one that worked, where the exchange lets one go on. */
  kept: SocketAddress | null
  whenReady: (() => void) | null
  lastError: unknown
  badge: Badge
}

/** Something said that has no answer yet. */
type Said = {
  sent: boolean
  answer: (said: unknown) => void
  fail: (error: ExchangeError) => void
}

export class TopicPool {
  private readonly wires: Array<Wire> = []
  private readonly listeners = new Map<string, Set<Listener>>()
  private readonly homes = new Map<string, Wire>()
  private readonly pace: RequestLimiter | null
  private readonly said = new Map<number, Said>()
  private nextNumber = FIRST_NUMBER
  private closed = false

  constructor(private readonly opts: PoolOptions) {
    const { pace } = opts.rule
    this.pace = pace
      ? createRequestLimiter({ capacity: pace.frames, windowMs: pace.perMs })
      : null
  }

  listen(topic: Topic, listener: Listener): () => void {
    if (this.closed) throw this.isClosed()
    const { name } = topic
    let listeners = this.listeners.get(name)
    if (!listeners) {
      listeners = new Set()
      this.listeners.set(name, listeners)
    }
    listeners.add(listener)
    const wire = this.homes.get(name) ?? this.home(topic)
    const release = wire.session.acquire(
      name,
      {
        state: null,
        subscribe: () => this.want(wire, topic),
        unsubscribe: () => this.drop(wire, topic),
      },
      (news) => listener.hear(news as never),
    )
    let left = false
    return () => {
      if (left) return
      left = true
      listeners.delete(listener)
      if (listeners.size === 0) this.listeners.delete(name)
      release()
    }
  }

  /**
   * Says one thing on whichever connection there is, and waits for the answer.
   * It is said once: when the connection breaks before the answer came, nobody
   * here knows what became of it.
   */
  say(
    frame: (number: number, badge: Badge) => string,
    withinMs: number,
  ): Promise<unknown> {
    if (this.closed) return Promise.reject(this.isClosed())
    const wire = this.wires.at(0) ?? this.open()
    const number = this.nextNumber++
    return new Promise((resolve, reject) => {
      const over = () => {
        clearTimeout(timer)
        this.said.delete(number)
        release()
      }
      const said: Said = {
        sent: false,
        answer: (answer) => {
          over()
          resolve(answer)
        },
        fail: (error) => {
          over()
          reject(said.sent ? error : unsent(error))
        },
      }
      this.said.set(number, said)
      const timer = setTimeout(
        () =>
          said.fail(
            new ExchangeError(
              'network',
              this.opts.exchange,
              'The exchange did not answer in time',
            ),
          ),
        withinMs,
      )
      // Holds the connection for as long as it takes, and hears it is ready.
      const release = wire.session.acquire(
        `say ${number}`,
        {
          state: null,
          subscribe: () => {
            if (said.sent || !wire.session.isReady) return
            said.sent = true
            wire.session.send(frame(number, wire.badge))
          },
          unsubscribe: () => {},
        },
        () => {},
      )
    })
  }

  /** Asks for a topic again, for a book that has a hole in it. */
  again(topic: Topic): void {
    const wire = this.homes.get(topic.name)
    if (!wire?.session.isReady) return
    wire.leave.set(topic.name, topic)
    wire.join.set(topic.name, topic)
    this.gather(wire)
  }

  /** Connects again everywhere, because the address may be another one now. */
  restart(): void {
    for (const wire of this.wires) {
      wire.kept = null
      wire.session.restart()
    }
  }

  close(): void {
    this.closed = true
    this.failAll(this.isClosed())
    for (const wire of this.wires) {
      if (wire.gathering) clearTimeout(wire.gathering)
      if (wire.again) clearTimeout(wire.again)
      wire.whenReady?.()
      wire.session.destroy()
    }
    this.wires.length = 0
    this.homes.clear()
    this.listeners.clear()
  }

  // Connections

  private home(topic: Topic): Wire {
    const room = this.opts.rule.room ?? Infinity
    const wire =
      this.wires.find((each) => each.topics.size < room) ?? this.open()
    wire.topics.set(topic.name, topic)
    this.homes.set(topic.name, wire)
    return wire
  }

  private open(): Wire {
    const wire = this.connect()
    this.wires.push(wire)
    return wire
  }

  private connect(): Wire {
    const { rule, network } = this.opts
    const newLine = (): Line => ({
      answer: (frame) => wire.session.send(frame),
      notes: new Map(),
    })
    const wire: Wire = {
      topics: new Map(),
      join: new Map(),
      leave: new Map(),
      gathering: null,
      replacing: false,
      turn: 0,
      line: { answer: () => {}, notes: new Map() },
      pingMs: rule.ping?.everyMs ?? DEFAULT_PING_MS,
      again: null,
      address: null,
      kept: null,
      whenReady: null,
      lastError: null,
      badge: { token: '' },
      session: new SocketSession({
        connect: network.connect,
        wakeSource: network.wake ?? null,
        url: async () => {
          const address = await this.addressOf(wire).catch((error: unknown) => {
            // The same key is not taken a second later either.
            if (isAboutKey(error)) {
              this.refuse(wire, error.said ?? error.message, error.kind)
            }
            throw error
          })
          wire.address = address
          wire.badge = { token: address.token ?? '' }
          if (address.pingEveryMs) wire.pingMs = address.pingEveryMs
          this.keepAddress(wire, address)
          return address.url
        },
        onMessage: (data) => {
          if (wire.address?.keep) wire.kept = wire.address
          this.read(wire, data)
        },
        onOpen: () => {
          wire.turn++
          wire.line = newLine()
          wire.join.clear()
          wire.leave.clear()
          wire.lastError = null
        },
        ...(rule.ping
          ? {
              ping: { intervalMs: () => wire.pingMs, frame: rule.ping.frame },
            }
          : {}),
        ...(rule.silenceMs === undefined
          ? {}
          : { livenessTimeoutMs: rule.silenceMs }),
        ...(rule.waits || this.opts.signIn
          ? {
              authenticate: () => {
                const ready = this.untilReady(wire)
                const { signIn } = this.opts
                if (signIn) wire.session.send(signIn())
                return ready
              },
            }
          : {}),
        ...(this.opts.onLatency
          ? { onLatencySample: this.opts.onLatency }
          : {}),
        onConnectError: (error) => {
          wire.lastError = error
        },
        onReconnectScheduled: (retryInMs) => {
          // The reason is only known a moment later when a connect failed.
          queueMicrotask(() => {
            this.failAll(wire.lastError)
            this.tell(wire, {
              is: 'waiting',
              retryInMs,
              error: wire.lastError,
              since: wire.session.heardAt,
            })
          })
        },
      }),
    }
    return wire
  }

  /**
   * The address it had, when that goes on, or another one. One that did not get
   * us in is not tried twice.
   */
  private async addressOf(wire: Wire): Promise<SocketAddress> {
    const { kept } = wire
    const { address, keep } = this.opts
    if (kept && keep) {
      try {
        await keep(kept)
        wire.kept = null
        return kept
      } catch (error) {
        if (mayPass(error)) throw error
        wire.kept = null
      }
    }
    return address()
  }

  /** Asks for the address again before it runs out, while we are there. */
  private keepAddress(
    wire: Wire,
    address: SocketAddress,
    inMs = address.againEveryMs,
  ): void {
    if (wire.again) clearTimeout(wire.again)
    wire.again = null
    if (!inMs || this.closed) return
    const { keep } = this.opts
    const another = (): void => {
      if (!this.closed) wire.session.restart()
    }
    wire.again = setTimeout(() => {
      wire.again = null
      if (!wire.session.isOpen) return
      const same = address.keep && keep?.(address).then(() => address)
      ;(same ?? this.opts.address()).then(
        (now) => {
          if (now.url !== address.url) {
            another()
            return
          }
          wire.badge = { token: now.token ?? '' }
          this.keepAddress(wire, now)
        },
        (error: unknown) => {
          // It is over, and the way back asks for a new one.
          if (same && !mayPass(error)) another()
          else this.keepAddress(wire, address, ADDRESS_RETRY_MS)
        },
      )
    }, inMs)
  }

  private untilReady(wire: Wire): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        wire.whenReady = null
        reject(
          new ExchangeError(
            'network',
            this.opts.exchange,
            'The exchange opened a connection and never said that it was ready',
          ),
        )
      }, READY_TIMEOUT_MS)
      wire.whenReady = () => {
        clearTimeout(timer)
        wire.whenReady = null
        resolve()
      }
    })
  }

  private tell(wire: Wire, state: LineState): void {
    if (this.closed) return
    for (const name of wire.topics.keys()) this.tellOne(name, state)
  }

  private tellOne(name: string, state: LineState): void {
    for (const listener of [...(this.listeners.get(name) ?? [])]) {
      listener.line(state)
    }
  }

  // Asking

  private want(wire: Wire, topic: Topic): void {
    // Nothing is sent before the connection is ready. Once it is, the session
    // comes by here again for every topic.
    if (!wire.session.isReady) return
    // Somebody left and came back before we had said so.
    if (!topic.anew && wire.leave.delete(topic.name)) return
    wire.join.set(topic.name, topic)
    this.tellOne(topic.name, { is: 'asked' })
    this.gather(wire)
  }

  private drop(wire: Wire, topic: Topic): void {
    wire.topics.delete(topic.name)
    this.homes.delete(topic.name)
    if (!wire.session.isReady) return
    if (wire.join.delete(topic.name)) return
    wire.leave.set(topic.name, topic)
    this.gather(wire)
  }

  private gather(wire: Wire): void {
    wire.gathering ??= setTimeout(() => {
      wire.gathering = null
      const { rule } = this.opts
      if (rule.replaces) {
        void this.replace(wire)
        return
      }
      const leave = [...wire.leave.values()]
      const join = [...wire.join.values()]
      wire.leave.clear()
      wire.join.clear()
      this.send(wire, leave, rule.leave)
      this.send(wire, join, rule.join)
    }, GATHER_MS)
  }

  /**
   * All of it in one frame, as it is when that frame may go: what comes or
   * leaves while it waits is in it.
   */
  private async replace(wire: Wire): Promise<void> {
    if (wire.replacing) return
    wire.replacing = true
    await this.pace?.acquire()
    wire.replacing = false
    if (!wire.session.isReady || wire.topics.size === 0) return
    wire.join.clear()
    wire.leave.clear()
    const asks = [...wire.topics.values()].map((topic) => topic.ask)
    for (const frame of this.opts.rule.join(asks, wire.badge, wire.line)) {
      wire.session.send(frame)
    }
  }

  private send(
    wire: Wire,
    topics: Array<Topic>,
    spell: SocketRule['join'],
  ): void {
    const perFrame = this.opts.rule.perFrame ?? topics.length
    const { turn } = wire
    for (let at = 0; at < topics.length; at += perFrame) {
      const asks = topics.slice(at, at + perFrame).map((topic) => topic.ask)
      for (const frame of spell(asks, wire.badge, wire.line)) {
        if (!this.pace) {
          wire.session.send(frame)
          continue
        }
        void this.pace.acquire().then(() => {
          if (wire.turn === turn) wire.session.send(frame)
        })
      }
    }
  }

  // Hearing

  private read(wire: Wire, data: SocketMessage): void {
    let news: Array<News>
    try {
      news = this.opts.rule.read(parse(data), wire.line)
    } catch (cause) {
      this.opts.onTrouble?.(
        new ExchangeError(
          'unreadable',
          this.opts.exchange,
          'The exchange sent something that could not be read',
          { cause },
        ),
      )
      return
    }
    for (const each of news) {
      if (each === 'pong') wire.session.notePong()
      else if (each === 'ready') wire.whenReady?.()
      else if ('answers' in each) {
        this.said.get(each.answers)?.answer(each.said)
      } else if ('denied' in each) {
        this.refuse(wire, each.denied, 'key')
        this.failAll(
          new ExchangeError(
            'key',
            this.opts.exchange,
            'The exchange did not accept the key',
            { said: each.denied },
          ),
        )
        return
      } else if ('lost' in each) {
        wire.lastError = new ExchangeError(
          'network',
          this.opts.exchange,
          'The exchange ended the connection',
          { said: each.lost },
        )
        wire.session.restart()
        return
      } else wire.session.emit(each.on, each)
    }
  }

  /** Nobody gets in here with this key. */
  private refuse(wire: Wire, said: string, kind: TroubleKind): void {
    for (const on of [...wire.topics.keys()]) {
      wire.session.emit(on, { on, refused: said, kind })
    }
  }

  private failAll(error: unknown): void {
    const why = isExchangeError(error)
      ? error
      : new ExchangeError(
          'network',
          this.opts.exchange,
          'The connection to the exchange broke',
          { cause: error },
        )
    for (const said of [...this.said.values()]) said.fail(why)
  }

  private isClosed(): ExchangeError {
    return new ExchangeError(
      'closed',
      this.opts.exchange,
      'This connection to the exchange was closed',
    )
  }
}

const isAboutKey = (error: unknown): error is ExchangeError =>
  isExchangeError(error) && (error.kind === 'key' || error.kind === 'needs-app')

const unsent = (error: ExchangeError): ExchangeError =>
  new ExchangeError(error.kind, error.exchange, error.message, {
    said: error.said ?? undefined,
    cause: error,
    unsent: true,
  })

const utf8 = new TextDecoder()

/** { and }, or [ and ]. */
const isJson = (first: number, last: number): boolean =>
  (first === 123 && last === 125) || (first === 91 && last === 93)

function parse(data: SocketMessage): unknown {
  if (typeof data !== 'string') {
    const bytes = new Uint8Array(data)
    if (isGzip(bytes)) return parse(utf8.decode(gunzip(bytes)))
    // Some send plain JSON that way (KuCoin). Anything else is packed.
    return isJson(bytes[0], bytes[bytes.length - 1])
      ? readJson(utf8.decode(bytes))
      : bytes
  }
  const first = data.charCodeAt(0)
  // Anything else is a word, like 'pong'.
  if (first !== 123 && first !== 91) return data
  return readJson(data)
}
