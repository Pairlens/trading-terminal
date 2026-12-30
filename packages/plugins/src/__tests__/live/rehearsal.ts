// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every kind of order once, on the test network of an exchange.
 *
 * The tests read an order as it leaves and compare it with ccxt's. What they
 * cannot know is what the exchange makes of it, because nobody but us has ever
 * sent these requests. This is run by hand before an exchange moves to our own
 * library, with a key of a demo account:
 *
 *   bun run rehearse okx
 *
 * It drives the connector the terminal uses, and believes an order only when
 * the exchange tells of it again: in the list of open orders, in the news of
 * the account, in the balances or in the positions.
 *
 * Paper is written into it. There is no switch for a real account.
 *
 * Kraken, KuCoin, Coinbase and MEXC have no test network. On paper they look an
 * order over and throw it away, and `haveLookedOver` is what can be found out that
 * way.
 */
import type {
  Candle,
  NormalizedBalance,
  NormalizedOrderUpdate,
  NormalizedPosition,
  OrderFeedState,
  OrderParams,
  OrderResult,
} from '@pairlens/market-engine/types'
import type {
  CapabilityId,
  PluginInstance,
} from '@pairlens/plugin-system/types'
import type { PredictionEventsResponse } from '@pairlens/shared/instrument-types'
import type { NormalizedPredictionPosition } from '../../exchange-connector/predictions'

export type Rehearsal = {
  /** A connector whose account is connected as `rehearsal`, on paper. */
  plugin: PluginInstance
  market: string
  kind: 'spot' | 'perp' | 'outcome'
  pair: string
  country: string
  /** Contracts of a position. */
  contracts?: string
  /** A stop loss and a take profit as one order on coins that are there. */
  brackets?: boolean
  /**
   * Whether an order may bring its stop loss and take profit along: a purchase
   * for money, or the one that opens a position. `limit`: only a purchase that
   * names its price may.
   */
  exitsOnOrder?: boolean | 'limit'
  say?: (line: string) => void
  /** How long the exchange has to tell of something. */
  patienceMs?: number
  everyMs?: number
}

export type Step = { name: string; ok: boolean; info: string }

export const REHEARSAL_ACCOUNT = 'rehearsal'

/** In the currency the coins are priced in. */
const SPENT = 50
/** What an account needs of it, for every step at once. */
const NEEDED = SPENT * 6

type Row = NormalizedOrderUpdate
type Asked = Omit<OrderParams, 'market' | 'pair' | 'mode'>

const words = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
const nearly = (a: number, b: number, share: number) =>
  Math.abs(a - b) <= Math.abs(b) * share

function sure(holds: unknown, otherwise: string): asserts holds {
  if (!holds) throw new Error(otherwise)
}

type Account = Pick<Rehearsal, 'plugin' | 'market' | 'country'>

const balancesOf = (
  { plugin, market, country }: Account,
  pair: string,
): Promise<Array<NormalizedBalance>> =>
  plugin.execute({
    capability: 'trading:balances',
    params: { credentialId: REHEARSAL_ACCOUNT },
    context: { pair, market, timeframe: '1m', mode: 'paper', country },
  }) as Promise<Array<NormalizedBalance>>

/** What is free of a currency, or of the one that is paid for it. */
const freeIn = (rows: Array<NormalizedBalance>, currency: string): number =>
  Number(
    (
      rows.find((row) => row.settles === currency) ??
      rows.find((row) => row.currency === currency)
    )?.available ?? 0,
  )

/**
 * The first of these pairs that the account has the money for, because not
 * every demo account gets the same: in Europe OKX has no USDT to give. With no
 * pair it is none of them. `has` is all that is in the account.
 */
export async function pairFor(
  account: Account,
  pairs: ReadonlyArray<string>,
): Promise<{ pair: string | null; has: string }> {
  const rows = await balancesOf(account, pairs[0])
  const held = rows.filter(({ available }) => Number(available) > 0)
  return {
    pair:
      pairs.find((pair) => {
        const [, quote, settle = quote] = pair.split('-')
        return freeIn(rows, settle) >= NEEDED
      }) ?? null,
    has:
      held.map((row) => `${row.available} ${row.currency}`).join(', ') ||
      'nothing',
  }
}

/**
 * The question about bitcoin that is open now. It is one of the few that people
 * trade on where nothing is real, and a rehearsal is over long before it is.
 */
export async function openQuestion({
  plugin,
  market,
  country,
}: Account): Promise<string> {
  const { events } = (await plugin.execute({
    capability: 'market-data:events',
    params: { preset: 'crypto-updown' },
    context: { pair: '', market, timeframe: '1m', mode: 'paper', country },
  })) as PredictionEventsResponse
  const windows = events.flatMap(({ upDown }) =>
    upDown?.asset === 'BTC' ? [upDown] : [],
  )
  const last = windows.sort((a, b) => b.closesMs - a.closesMs).at(0)
  // They follow one another, and the next one opens when this one ends.
  if (!last || last.closesMs - Date.now() < 3 * 60_000) {
    throw new Error(
      'The question about bitcoin is ending right now. Try again in three minutes',
    )
  }
  return last.up.pairKey
}

/** It read the order and understood it, and the account is too empty for it. */
const TOO_EMPTY = /insufficient|not enough|reduce/i

/**
 * Every kind of order once, for an exchange that only looks them over. The key
 * is one of a real account, and nothing about that account changes: an order
 * that got a number was placed, and that is a step that failed.
 */
export async function haveLookedOver(
  options: Pick<
    Rehearsal,
    'plugin' | 'market' | 'kind' | 'pair' | 'country' | 'contracts' | 'say'
  > & {
    /** It looks at no order that waits for a price. */
    noTriggers?: boolean
    /** One that waits needs a limit price, and two of them are one order. */
    stopsAtLimit?: boolean
  },
): Promise<Array<Step>> {
  const { plugin, market, kind, pair, country, contracts, say } = options
  const isPerp = kind === 'perp'
  const steps: Array<Step> = []
  const ask = <T>(capability: CapabilityId, params: object = {}): Promise<T> =>
    plugin.execute({
      capability,
      params: { credentialId: REHEARSAL_ACCOUNT, ...params },
      context: { pair, market, timeframe: '1m', mode: 'paper', country },
    }) as Promise<T>

  async function step(name: string, run: () => Promise<string>) {
    const [ok, info] = await run().then(
      (said) => [true, said] as const,
      (error: unknown) => [false, words(error)] as const,
    )
    steps.push({ name, ok, info })
    say?.(`${ok ? '✓' : '✗'} ${name}\n    ${info}`)
  }

  let price = 0
  await step('The account opens', async () => {
    const [bar] = await ask<Array<Candle>>('market-data:history', {
      pair,
      timeframe: '1m',
      limit: 1,
    })
    price = bar?.close ?? 0
    sure(price > 0, `no price for ${pair}`)
    const rows = await balancesOf(options, pair)
    if (!isPerp) return `${rows.length} currencies, and ${pair} at ${price}`
    const held = await ask<Array<NormalizedPosition>>('trading:positions')
    return `${held.length} positions, and ${pair} at ${price}`
  })
  if (price === 0) return steps

  const at = (share: number) => String(price * share)
  const size = isPerp
    ? { size: contracts ?? '1', tgtCcy: 'contracts' as const }
    : { size: (SPENT / price).toFixed(8), tgtCcy: 'base_ccy' as const }
  const closes = isPerp ? { reduceOnly: true } : {}
  const orders: Array<[name: string, order: Asked]> = [
    ['A limit order', { ...size, side: 'buy', type: 'limit', price: at(0.8) }],
    ['An order at the market', { ...size, side: 'buy', type: 'market' }],
    isPerp
      ? ['A short', { ...size, side: 'sell', type: 'market' }]
      : [
          'A purchase for money',
          {
            side: 'buy',
            type: 'market',
            size: String(SPENT),
            tgtCcy: 'quote_ccy',
          },
        ],
    [
      'A stop loss',
      {
        ...size,
        ...closes,
        side: 'sell',
        type: 'market',
        trigger: { triggerPrice: at(0.9), triggerType: 'sl' },
      },
    ],
    [
      'A take profit at a limit',
      {
        ...size,
        ...closes,
        side: 'sell',
        type: 'limit',
        price: at(1.09),
        trigger: { triggerPrice: at(1.1), triggerType: 'tp' },
      },
    ],
  ]
  if (options.stopsAtLimit) {
    const [, stop] = orders[3]
    orders[3] = [
      'A stop loss at a limit',
      { ...stop, type: 'limit', price: at(0.89) },
    ]
    orders.push([
      'A stop loss and a take profit as one',
      {
        ...size,
        side: 'sell',
        type: 'market',
        bracket: { stopPrice: at(0.9), targetPrice: at(1.1) },
      },
    ])
  }
  for (const [name, order] of orders) {
    if (order.trigger && options.noTriggers) continue
    await step(name, async () => {
      const { success, orderId, error } = await ask<OrderResult>(
        'trading:orders',
        { action: 'place', market, pair, mode: 'paper', ...order },
      )
      sure(!orderId, `it was placed, as order ${orderId}: cancel it there`)
      if (success) return 'would be taken'
      sure(TOO_EMPTY.test(error ?? ''), `refused: ${error}`)
      return `would be taken if the account had more in it (${error})`
    })
  }
  return steps
}

export async function rehearse(options: Rehearsal): Promise<Array<Step>> {
  const { plugin, market, kind, pair, country } = options
  const { say = () => {}, patienceMs = 15_000, everyMs = 500 } = options
  const isPerp = kind === 'perp'
  const [base, quote, settle = quote] =
    kind === 'outcome' ? [pair, 'USD'] : pair.split('-')
  const contracts = options.contracts ?? '1'
  const steps: Array<Step> = []
  const news: Array<Row> = []

  const about = (capability: CapabilityId, params: object) => ({
    capability,
    params: { credentialId: REHEARSAL_ACCOUNT, ...params },
    context: { pair, market, timeframe: '1m', mode: 'paper' as const, country },
  })
  const ask = <T>(capability: CapabilityId, params: object = {}): Promise<T> =>
    plugin.execute(about(capability, params)) as Promise<T>

  // What the exchange says

  const orders = () =>
    ask<{ open: Array<Row>; history: Array<Row> }>('trading:orders', {
      action: 'list',
    })
  const open = async (): Promise<Array<Row>> =>
    (await orders()).open.filter((order) => order.pair === pair)
  const freeOf = async (currency: string): Promise<number> =>
    freeIn(await balancesOf(options, pair), currency)
  const position = async (): Promise<NormalizedPosition | undefined> => {
    const rows = await ask<Array<NormalizedPosition>>('trading:positions')
    return rows.find((row) => row.pair === pair && row.contracts > 0)
  }

  /** Asks until the answer is there. An exchange needs a moment as well. */
  async function until<T>(
    look: () => Promise<T | null | undefined | false>,
    otherwise: string | (() => string),
  ): Promise<T> {
    const end = Date.now() + patienceMs
    for (;;) {
      const found = await look()
      if (found) return found
      if (Date.now() > end) {
        throw new Error(typeof otherwise === 'string' ? otherwise : otherwise())
      }
      await new Promise((resolve) => setTimeout(resolve, everyMs))
    }
  }

  // What is done

  const send = (order: Asked): Promise<OrderResult> =>
    ask('trading:orders', {
      action: 'place',
      market,
      pair,
      mode: 'paper',
      ...order,
    })

  async function place(order: Asked): Promise<string> {
    const { success, orderId, error, without } = await send(order)
    sure(success, `refused: ${error}`)
    sure(orderId, 'taken, and nobody said its number')
    sure(!without, `placed without its stop loss and take profit: ${without}`)
    return orderId
  }

  const cancel = async ({ orderId, triggerOrder }: Row): Promise<void> => {
    const { success, error } = await ask<OrderResult>('trading:orders', {
      action: 'cancel',
      pair,
      orderId,
      ...(triggerOrder ? { trigger: true } : {}),
    })
    sure(success, `cannot be cancelled: ${error}`)
  }

  const listed = (orderId: string): Promise<Row> =>
    until(
      async () => (await open()).find((order) => order.orderId === orderId),
      'is not among the open orders',
    )
  const heard = (orderId: string, status: Row['status']): Promise<Row> =>
    until(
      async () =>
        news.find(
          (order) => order.orderId === orderId && order.status === status,
        ),
      () =>
        `no news that it is ${status}. Heard of it: ${
          news
            .filter((order) => order.orderId === orderId)
            .map((order) => order.status)
            .join(', ') || 'nothing'
        }`,
    )
  const gone = (orderId: string) =>
    until(
      async () => !(await open()).some((order) => order.orderId === orderId),
      'is still among the open orders after it was cancelled',
    )

  /** An order that waits: listed as it was asked for, cancelled, gone. */
  async function comesAndGoes(order: Asked, wait: Partial<Row>) {
    const orderId = await place(order)
    const row = await listed(orderId)
    sure(row.side === order.side, `is listed as a ${row.side}`)
    for (const [field, value] of Object.entries(wait)) {
      const got = row[field as keyof Row]
      // Sizes are cut to what the market takes, and prices barely.
      const same =
        got === value ||
        nearly(Number(got), Number(value), field === 'size' ? 0.05 : 0.001)
      sure(same, `is listed with ${field} ${got} and not ${value}`)
    }
    await cancel(row)
    await gone(orderId)
    await heard(orderId, 'cancelled')
    return `order ${orderId} came and went`
  }

  /** What waited here before this run, which is not ours to touch. */
  let older: Set<string> | null = null
  const waiting = async () =>
    (await open()).filter((order) => !older?.has(order.orderId))
  async function clear(): Promise<number> {
    const rows = await waiting()
    for (const row of rows) {
      // Two that belong together go together, so the second may be gone.
      await cancel(row).catch(() => {})
    }
    await until(async () => (await waiting()).length === 0, 'orders stay open')
    return rows.length
  }

  let stuck: string | null = null
  /** One step. When one that others stand on fails, those are left out. */
  async function step(
    name: string,
    run: () => Promise<string>,
    { carries = false } = {},
  ): Promise<void> {
    if (stuck) {
      steps.push({ name, ok: false, info: `left out, because ${stuck}` })
      return say(`· ${name}: left out`)
    }
    try {
      finish(name, true, await run())
    } catch (error) {
      finish(name, false, words(error))
      if (carries) stuck = `"${name}" failed`
    }
  }
  function finish(name: string, ok: boolean, info: string) {
    steps.push({ name, ok, info })
    say(`${ok ? '✓' : '✗'} ${name}\n    ${info}`)
  }

  const onMarket = options.exitsOnOrder === true
  const exits = onMarket
    ? () => ({ exits: { stopPrice: at(0.9), targetPrice: at(1.1) } })
    : () => ({})
  /** What an order brought along is there, and goes again. */
  async function exitsWait(): Promise<void> {
    const rows = await until(async () => {
      const found = await waiting()
      return found.length > 0 && found
    }, 'neither the stop loss nor the take profit is there')
    sure(
      rows.every((row) => row.side === 'sell' && row.triggerOrder),
      'what waits is not a sale behind a price',
    )
    await clear()
  }

  let price = 0
  /** Coins that were there before. */
  let coins = 0
  const at = (share: number) => String(price * share)
  /** So many coins for the money of one purchase. */
  const coinsAt = (share: number) => (SPENT / (price * share)).toFixed(8)

  const stop = plugin.subscribe!(about('trading:orders', {}), (said) => {
    for (const one of [said].flat() as Array<Row | OrderFeedState>) {
      if (one.type === 'feed') say(`    (news of the account: ${one.state})`)
      else news.push(one)
    }
  })

  try {
    await step(
      'The account opens, and there is money in it',
      async () => {
        const money = await freeOf(settle)
        sure(
          money >= NEEDED,
          `${money} ${settle} is not enough, it takes ${NEEDED}`,
        )
        coins = isPerp ? 0 : await freeOf(base)
        older = new Set((await open()).map(({ orderId }) => orderId))
        // Every answer has a price between 0 and 1, whatever it is about.
        if (kind === 'outcome') return `${money} ${settle}`
        const bars = await ask<Array<Candle>>('market-data:history', {
          pair,
          timeframe: '1m',
          limit: 2,
        })
        price = bars.at(-1)?.close ?? 0
        sure(price > 0, `no price for ${pair}`)
        if (isPerp) {
          sure(
            !(await position()),
            `there is a position in ${pair} already, close it first`,
          )
        }
        return `${money} ${settle}, and ${base} at ${price}`
      },
      { carries: true },
    )
    await { spot, perp, outcome }[kind]()
  } finally {
    // Whatever went wrong, nothing of this run stays behind.
    if (older) {
      stuck = null
      await step('Nothing is left behind', async () => {
        const cancelled = await clear()
        const left = isPerp ? await position() : undefined
        if (left) {
          await place({
            side: left.side === 'long' ? 'sell' : 'buy',
            type: 'market',
            size: String(left.contracts),
            tgtCcy: 'contracts',
            reduceOnly: true,
          })
          await until(async () => !(await position()), 'a position stays open')
        }
        return `${cancelled} orders cancelled, ${left ? 'the position closed' : 'nothing to close'}`
      })
    }
    stop()
  }
  return steps

  async function twice(asked: Asked) {
    await step('The same order twice is one order', async () => {
      const order: Asked = {
        ...asked,
        clientOrderId: `rehearse${Date.now().toString(36)}`,
      }
      const orderId = await place(order)
      const again = await send(order)
      const rows = await waiting()
      sure(rows.length === 1, `there are ${rows.length} orders now`)
      await cancel(await listed(orderId))
      await gone(orderId)
      return again.success
        ? 'the second one was answered with the first'
        : `the second one was refused: ${again.error}`
    })
  }

  async function tooMuch(order: () => Promise<Asked>) {
    await step('More than there is money for is refused', async () => {
      const { success, unsure, error } = await send(await order())
      sure(!success, 'it was taken')
      sure(!unsure, `nobody could say what became of it: ${error}`)
      return `${error}`
    })
  }

  // Coins

  async function spot() {
    const bought = async () => (await freeOf(base)) - coins
    /** Rounded down, so it is never more than there is. */
    const mineToSell = async () =>
      (Math.floor((await bought()) * 1e6) / 1e6).toFixed(6)

    await step('A limit order far from the price, then cancelled', () =>
      comesAndGoes(
        {
          side: 'buy',
          type: 'limit',
          size: coinsAt(0.8),
          tgtCcy: 'base_ccy',
          price: at(0.8),
        },
        { type: 'limit', price: at(0.8), size: coinsAt(0.8) },
      ),
    )

    await twice({
      side: 'buy',
      type: 'limit',
      size: coinsAt(0.8),
      tgtCcy: 'base_ccy',
      price: at(0.8),
    })

    await step(
      onMarket
        ? 'A purchase for money, with a stop loss and a take profit'
        : 'A purchase for money',
      async () => {
        const orderId = await place({
          side: 'buy',
          type: 'market',
          size: String(SPENT),
          tgtCcy: 'quote_ccy',
          ...exits(),
        })
        const { fillSize, avgPrice } = await heard(orderId, 'filled')
        const spent = Number(fillSize) * Number(avgPrice)
        sure(nearly(spent, SPENT, 0.05), `it spent ${spent} and not ${SPENT}`)
        const filled = `${fillSize} ${base} at ${avgPrice}`
        if (!onMarket) return filled
        await exitsWait()
        return `${filled}, and its exits came and went`
      },
      { carries: true },
    )

    await step('A purchase in coins', async () => {
      const orderId = await place({
        side: 'buy',
        type: 'market',
        size: coinsAt(1),
        tgtCcy: 'base_ccy',
      })
      const { fillSize } = await heard(orderId, 'filled')
      sure(
        nearly(Number(fillSize), Number(coinsAt(1)), 0.02),
        `it bought ${fillSize} ${base} and not ${coinsAt(1)}`,
      )
      return `${fillSize} ${base}`
    })

    if (options.exitsOnOrder === 'limit') {
      await step(
        'A purchase at a limit, with a stop loss and a take profit',
        async () => {
          const orderId = await place({
            side: 'buy',
            type: 'limit',
            size: coinsAt(1),
            tgtCcy: 'base_ccy',
            // Above the price, so it is filled at once.
            price: at(1.005),
            exits: { stopPrice: at(0.9), targetPrice: at(1.1) },
          })
          const { fillSize } = await heard(orderId, 'filled')
          await exitsWait()
          return `${fillSize} ${base}, and its exits came and went`
        },
      )
    }

    if (options.brackets) {
      await step('A stop loss and a take profit as one order', async () =>
        comesAndGoes(
          {
            side: 'sell',
            type: 'market',
            size: await mineToSell(),
            tgtCcy: 'base_ccy',
            bracket: { stopPrice: at(0.9), targetPrice: at(1.1) },
          },
          { triggerOrder: true },
        ),
      )
    }

    await step('A stop loss that sells at the market', async () =>
      comesAndGoes(
        {
          side: 'sell',
          type: 'market',
          size: await mineToSell(),
          tgtCcy: 'base_ccy',
          trigger: { triggerPrice: at(0.9), triggerType: 'sl' },
        },
        { triggerOrder: true, triggerPrice: at(0.9) },
      ),
    )

    await step('A take profit that sells at a limit', async () =>
      comesAndGoes(
        {
          side: 'sell',
          type: 'limit',
          size: await mineToSell(),
          tgtCcy: 'base_ccy',
          price: at(1.09),
          trigger: { triggerPrice: at(1.1), triggerType: 'tp' },
        },
        { triggerOrder: true, triggerPrice: at(1.1) },
      ),
    )

    await tooMuch(async () => ({
      side: 'buy',
      type: 'limit',
      size: String(((await freeOf(quote)) * 3) / price),
      tgtCcy: 'base_ccy',
      price: at(0.8),
    }))

    await step('The coins are sold again', async () => {
      const size = await mineToSell()
      const orderId = await place({
        side: 'sell',
        type: 'market',
        size,
        tgtCcy: 'base_ccy',
      })
      await heard(orderId, 'filled')
      await inHistory(orderId)
      const left = await until(async () => {
        const rest = await bought()
        return rest < Number(size) * 0.01 && { rest }
      }, 'the coins are still there')
      return `${size} ${base} sold, ${left.rest.toFixed(8)} of dust stays`
    })
  }

  async function inHistory(orderId: string): Promise<void> {
    await until(
      async () =>
        (await orders()).history.some(
          (order) => order.orderId === orderId && order.status === 'filled',
        ),
      'is not among the past orders',
    )
  }

  // Answers to a question

  async function outcome() {
    const held = async (): Promise<number> => {
      const { positions } = await ask<{
        positions: Array<NormalizedPredictionPosition>
      }>('trading:positions')
      const row = positions.find((each) => each.pairKey === pair)
      return Number(row?.contracts ?? 0)
    }
    const before = await held().catch(() => 0)
    /** Next to nothing, which nobody sells it for. */
    const low: Asked = {
      side: 'buy',
      type: 'limit',
      size: contracts,
      tgtCcy: 'contracts',
      price: '0.01',
    }

    await step('A limit order far from the price, then cancelled', () =>
      comesAndGoes(low, { type: 'limit', price: '0.01', size: contracts }),
    )
    await twice(low)
    await tooMuch(async () => ({
      ...low,
      size: String(Math.ceil((await freeOf(settle)) * 300)),
    }))

    await step(
      'A purchase at whatever is asked',
      async () => {
        const orderId = await place({ ...low, price: '0.99' })
        const { fillSize, avgPrice } = await heard(orderId, 'filled')
        await until(
          async () => (await held()) >= before + Number(contracts),
          'it is not among the positions',
        )
        return `${fillSize} contracts at ${avgPrice}`
      },
      { carries: true },
    )

    await step('The contracts are sold again', async () => {
      const orderId = await place({ ...low, side: 'sell' })
      const { avgPrice } = await heard(orderId, 'filled')
      await until(async () => (await held()) === before, 'they are still there')
      await inHistory(orderId)
      return `at ${avgPrice}, and among the past orders`
    })
  }

  // Contracts

  async function perp() {
    const inContracts = { size: contracts, tgtCcy: 'contracts' } as const
    const standing = (side: 'long' | 'short') =>
      until(async () => {
        const row = await position()
        return row?.side === side && row
      }, `there is no ${side} position`)
    const closed = () =>
      until(async () => !(await position()), 'the position is still there')

    await step('A limit order far from the price, then cancelled', () =>
      comesAndGoes(
        {
          side: 'buy',
          type: 'limit',
          ...inContracts,
          price: at(0.8),
          leverage: 2,
        },
        { type: 'limit', price: at(0.8), size: contracts },
      ),
    )

    await step(
      onMarket
        ? 'A long with leverage, a stop loss and a take profit'
        : 'A long with leverage',
      async () => {
        const orderId = await place({
          side: 'buy',
          type: 'market',
          ...inContracts,
          leverage: 3,
          ...exits(),
        })
        await heard(orderId, 'filled')
        const row = await standing('long')
        sure(
          row.contracts === Number(contracts),
          `it is ${row.contracts} contracts and not ${contracts}`,
        )
        sure(row.leverage === 3, `its leverage is ${row.leverage} and not 3`)
        const opened = `${row.contracts} contracts at ${row.entryPrice}, 3x`
        if (!onMarket) return opened
        await exitsWait()
        return `${opened}, and its exits came and went`
      },
      { carries: true },
    )

    await step('A stop loss that may only close', () =>
      comesAndGoes(
        {
          side: 'sell',
          type: 'market',
          ...inContracts,
          reduceOnly: true,
          trigger: { triggerPrice: at(0.9), triggerType: 'sl' },
        },
        { triggerOrder: true, triggerPrice: at(0.9) },
      ),
    )

    await step('The long is closed', async () => {
      const orderId = await place({
        side: 'sell',
        type: 'market',
        ...inContracts,
        reduceOnly: true,
      })
      await heard(orderId, 'filled')
      await closed()
      await inHistory(orderId)
      return 'closed, and among the past orders'
    })

    await step('An order that may only close opens nothing', async () => {
      const { success, error } = await send({
        side: 'sell',
        type: 'market',
        ...inContracts,
        reduceOnly: true,
      })
      const row = await position()
      sure(!row, `it opened a ${row?.side}`)
      return success ? 'taken, and it did nothing' : `${error}`
    })

    await step('A short, opened and closed', async () => {
      await heard(
        await place({ side: 'sell', type: 'market', ...inContracts }),
        'filled',
      )
      await standing('short')
      await heard(
        await place({
          side: 'buy',
          type: 'market',
          ...inContracts,
          reduceOnly: true,
        }),
        'filled',
      )
      await closed()
      return 'opened and closed'
    })
  }
}
