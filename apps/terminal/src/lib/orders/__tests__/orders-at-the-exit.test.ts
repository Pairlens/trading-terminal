// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every place that can trade, on every exchange, read at the exit.
 *
 * December's order bugs all had tests on both sides of them. The assistant
 * asked for paper and nobody passed it on. A plan's amount was money to the
 * ticket and coins to the engine. A futures size was coins to the assistant and
 * contracts to the exchange. Each half was right about itself, and the tests
 * stood on the halves.
 *
 * So these have no halves. An order starts where a person starts it, passes
 * the guards, the plugin manager and the connector that ships, and is read off
 * the request the exchange would have received, the way that exchange reads
 * it. What it has to say is what the person asked for.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system'
import { readCcxtKv, writeCcxtKv } from '@pairlens/plugins/ccxt-connector'
import { futuresMarketsCacheKey } from '@pairlens/plugins/ccxt-futures-connector/listings'
import { openCountryFor } from '@pairlens/plugins/test-utils/open-country'
import {
  readArrived,
  readLeverage,
} from '@pairlens/plugins/test-utils/order-reader'
import { WIRE_PRICE } from '@pairlens/plugins/test-utils/order-wire'
import {
  NOWHERE_TO_PRACTISE,
  NO_PAPER,
  ONLY_LOOKED_AT,
  tapConnectors,
} from '@pairlens/plugins/test-utils/tapped-connectors'
import {
  account,
  botBuys,
  cancelAfterASwap,
  closeTheApp,
  openAWindow,
  openTheApp,
  placeWith,
  planBuys,
  readyPlan,
  refusal,
} from './from-the-app'
import type { ArrivedOrder } from '@pairlens/plugins/test-utils/order-reader'
import type { TappedConnector } from '@pairlens/plugins/test-utils/tapped-connectors'

import type { Mode } from './from-the-app'

openAWindow()
const { exchangeOrder, perpOrder } = await import('../terminal-order')
const { exitsPlan, exitsWay, orderExits } = await import('../ticket-exits')
const { getConnectorAdapterInfo } = await import('@/lib/market-data-provider')
const { assistantOrder } = await import('@/lib/copilot/assistant-order')
const { warmContractSizes } = await import('@/lib/futures/contract-size')
const { upsertOrderEvent } = await import('@/stores/order-events-store')
const { agentBuys } = await import('./from-an-agent')

const connectors = await tapConnectors()
const SPOT = connectors.filter((connector) => !connector.futures)
const PERPS = connectors.filter((connector) => connector.futures)

/**
 * One app with two accounts at every exchange, one paper and one live. An order
 * that loses its account on the way has two to choose from.
 */
const app = new PluginManager()
const place = placeWith(app)

/** What was remembered of each venue's contracts before, put back at the end. */
const before = new Map<string, unknown>()

beforeAll(async () => {
  openTheApp()
  // What the app remembers of each venue's contracts. It goes in first: a
  // connector reads it as it starts, and another test may have left its own.
  for (const { exchangeId, listing } of PERPS) {
    const key = futuresMarketsCacheKey(exchangeId)
    before.set(key, await readCcxtKv(key))
    await writeCcxtKv(key, { savedAt: Date.now(), markets: [listing] })
  }
  // The app also keeps the sizes it has read, and does not read them twice.
  await warmContractSizes()
  for (const { market, manifest, create, account: keys } of connectors) {
    await app.installPlugin(manifest, create)
    for (const mode of ['paper', 'live'] as const) {
      await app.activatePlugin(manifest.id, {
        ...keys,
        credentialId: account(mode).id,
        mode,
        country: openCountryFor(market),
      })
    }
  }
})

afterEach(() => {
  for (const connector of connectors) connector.sent.length = 0
})

afterAll(async () => {
  closeTheApp()
  for (const { manifest } of connectors) await app.uninstallPlugin(manifest.id)
  for (const [key, contracts] of before) await writeCcxtKv(key, contracts)
})

/** An order in the words of the person who asked for it. */
type Said = Omit<ArrivedOrder, 'paper' | 'size' | 'counts'> & { coins: number }

/** What the exchange understood, whichever unit it was told in. */
function heard({ market, sent, contract }: TappedConnector) {
  let leverage: number | undefined
  const orders: Array<Said & { paper: boolean }> = []
  for (const message of sent) {
    const set = readLeverage(message)
    if (set !== undefined) {
      leverage = set
      continue
    }
    const { size, counts, ...order } = readArrived(market, message)
    const coins = {
      coins: size,
      money: size / WIRE_PRICE,
      contracts: size * contract,
    }[counts]
    // KuCoin has a leverage on every order, and 1 is what it says for none.
    const chosen = leverage ?? order.leverage ?? 1
    leverage = undefined
    delete order.leverage
    orders.push({
      ...order,
      coins: Number(coins.toFixed(8)),
      ...(chosen > 1 ? { leverage: chosen } : {}),
    })
  }
  return orders
}

/** Somewhere an order starts, what is asked for there, and what that means. */
type Ask = {
  what: string
  /** Answers with why it was refused, or nothing. */
  send: (venue: TappedConnector, mode: Mode) => Promise<string | undefined>
  says: Array<Said>
}

type Typed = Pick<Parameters<typeof exchangeOrder>[0], 'side'> &
  Partial<Parameters<typeof exchangeOrder>[0]>

/** The order ticket on a spot pair, on the desktop and on the phone. */
const ticket =
  (typed: Typed): Ask['send'] =>
  async ({ market, pair }, mode) =>
    refusal(
      await place(
        exchangeOrder({
          type: 'market',
          amount: '0.01',
          amountIn: 'base',
          ...typed,
          market,
          pair,
          account: account(mode),
        }),
      ),
    )

/** What 0.01 BTC is in contracts, which is how a ticket counts there. */
const contractsFor = (contract: number) => String(0.01 / contract)

/** The order ticket on a perpetual, and the close button of a position. */
const perpTicket =
  (
    typed: Pick<Parameters<typeof perpOrder>[0], 'side'> &
      Partial<Parameters<typeof perpOrder>[0]>,
  ): Ask['send'] =>
  async ({ market, pair, contract }, mode) =>
    refusal(
      await place(
        perpOrder({
          type: 'market',
          contracts: contractsFor(contract),
          reduceOnly: false,
          ...typed,
          market,
          pair,
          account: account(mode),
        }),
      ),
    )

/** The assistant's card, once it is confirmed. */
const assistant =
  (
    asked: Pick<
      Parameters<typeof assistantOrder>[0],
      'side' | 'type' | 'price'
    >,
  ): Ask['send'] =>
  async ({ market, pair }, mode) => {
    const order = await assistantOrder(
      { size: 0.01, ...asked, market, pair },
      account(mode),
      [],
    )
    return order ? refusal(await place(order)) : 'no contract size'
  }

/** An AI from outside, once somebody held the button on its card. */
const agent =
  (asked: Omit<Parameters<typeof agentBuys>[1], 'market' | 'pair'>) =>
  ({ market, pair }: TappedConnector, mode: Mode) =>
    agentBuys(place, { ...asked, market, pair }, mode)

/** The same one, when it was told that it need not ask. */
const agentAlone =
  (asked: Omit<Parameters<typeof agentBuys>[1], 'market' | 'pair'>) =>
  ({ market, pair }: TappedConnector, mode: Mode) =>
    agentBuys(place, { ...asked, market, pair }, mode, true)

const bot: Ask['send'] = ({ market, pair }, mode) =>
  botBuys(place, { market, pair, price: WIRE_PRICE }, 0.01, account(mode).id)

const plan =
  (
    templateId: string,
    amount: Parameters<typeof planBuys>[2]['amount'],
  ): Ask['send'] =>
  ({ market, pair, manifest, futures }, mode) =>
    planBuys(
      place,
      { market, pair, price: WIRE_PRICE, manifest },
      {
        workflow: readyPlan(templateId),
        amount,
        account: account(mode),
        ...(futures ? { perp: { reduceOnly: false, leverage: 3 } } : {}),
      },
    )

/**
 * A trade drawn on the chart, out of the ticket it filled. An exchange gets the
 * exits with the order where it takes them, and right after it where not.
 */
const drawn =
  (
    typed: { side: 'buy' | 'sell'; limitPrice?: string },
    exits: { stop: string; target: string },
  ): Ask['send'] =>
  async ({ market, pair, manifest, futures, contract }, mode) => {
    const type = typed.limitPrice === undefined ? 'market' : 'limit'
    const venue = getConnectorAdapterInfo({ manifest }, true)!
    const way = exitsWay(venue, type, 'base')
    const amount = futures ? contractsFor(contract) : '0.01'
    if (way === 'together') {
      const order = {
        ...typed,
        type,
        market,
        pair,
        account: account(mode),
        exits: orderExits(exits),
      } as const
      return refusal(
        await place(
          futures
            ? perpOrder({ ...order, contracts: amount, reduceOnly: false })
            : exchangeOrder({ ...order, amount, amountIn: 'base' }),
        ),
      )
    }
    // The ticket says this one and has no button to press.
    if (way !== 'after') return way
    return planBuys(
      place,
      { market, pair, price: WIRE_PRICE, manifest },
      {
        workflow: exitsPlan(exits, 'Buy BTC'),
        amount: { amount, tgtCcy: 'base_ccy' },
        account: account(mode),
        ...(futures ? { perp: { reduceOnly: false } } : {}),
      },
    )
  }

const buy = { side: 'buy', type: 'market', coins: 0.01 } as const
const sell = { side: 'sell', type: 'market', coins: 0.01 } as const

const DRAWN_NOW = 'a drawn trade buys 0.01 BTC'
const DRAWN_BID = 'a drawn trade bids 59000'
const DRAWN_SHORT = 'a drawn trade offers 0.01 BTC at 61000'
const AROUND = { stop: '58200', target: '63000' }

const SPOT_ASKS: Array<Ask> = [
  {
    what: 'the ticket buys 0.01 BTC',
    send: ticket({ side: 'buy' }),
    says: [buy],
  },
  {
    what: 'the ticket buys for 600',
    send: ticket({ side: 'buy', amount: '600', amountIn: 'quote' }),
    says: [buy],
  },
  {
    what: 'the ticket sells 0.01 BTC',
    send: ticket({ side: 'sell' }),
    says: [sell],
  },
  {
    what: 'the ticket sells for 600',
    send: ticket({ side: 'sell', amount: '600', amountIn: 'quote' }),
    says: [sell],
  },
  {
    what: 'the ticket bids 59000 with 590',
    send: ticket({
      side: 'buy',
      type: 'limit',
      amount: '590',
      amountIn: 'quote',
      limitPrice: '59000',
    }),
    says: [{ ...buy, type: 'limit', price: 59000 }],
  },
  {
    what: 'the ticket sells if it falls to 57000',
    send: ticket({ side: 'sell', type: 'stop', stopPrice: '57000' }),
    says: [{ ...sell, waitsFor: 57000 }],
  },
  {
    what: 'the assistant buys 0.01 BTC',
    send: assistant({ side: 'buy', type: 'market' }),
    says: [buy],
  },
  {
    what: 'the assistant offers 0.01 BTC at 61000',
    send: assistant({ side: 'sell', type: 'limit', price: 61000 }),
    says: [{ ...sell, type: 'limit', price: 61000 }],
  },
  {
    what: 'an outside agent buys 0.01 BTC',
    send: agent({ side: 'buy', type: 'market', size: 0.01 }),
    says: [buy],
  },
  {
    what: 'an outside agent that need not ask buys 0.01 BTC',
    send: agentAlone({ side: 'buy', type: 'market', size: 0.01 }),
    says: [buy],
  },
  {
    what: 'an outside agent offers 0.01 BTC at 61000',
    send: agent({ side: 'sell', type: 'limit', size: 0.01, price: 61000 }),
    says: [{ ...sell, type: 'limit', price: 61000 }],
  },
  { what: 'a bot buys 0.01 BTC', send: bot, says: [buy] },
  {
    what: 'a plan buys for 600 and rests both exits',
    send: plan('bracket', { amount: '600', tgtCcy: 'quote_ccy' }),
    says: [buy, { ...sell, waitsFor: 58200 }, { ...sell, waitsFor: 63000 }],
  },
  {
    what: 'a plan buys 0.01 BTC and rests both exits',
    send: plan('bracket', { amount: '0.01', tgtCcy: 'base_ccy' }),
    says: [buy, { ...sell, waitsFor: 58200 }, { ...sell, waitsFor: 63000 }],
  },
  {
    what: DRAWN_NOW,
    send: drawn({ side: 'buy' }, AROUND),
    says: [buy, { ...sell, waitsFor: 58200 }, { ...sell, waitsFor: 63000 }],
  },
  {
    what: DRAWN_BID,
    send: drawn({ side: 'buy', limitPrice: '59000' }, AROUND),
    says: [
      {
        ...buy,
        type: 'limit',
        price: 59000,
        exits: { stop: 58200, target: 63000 },
      },
    ],
  },
]

const PERP_BOT = 'a bot buys 0.01 BTC'

const PERP_ASKS: Array<Ask> = [
  {
    what: 'the ticket buys 10 contracts',
    send: perpTicket({ side: 'buy' }),
    says: [buy],
  },
  {
    what: 'the ticket buys 10 contracts at 5x',
    send: perpTicket({ side: 'buy', leverage: 5 }),
    says: [{ ...buy, leverage: 5 }],
  },
  {
    what: 'a position closes',
    send: perpTicket({ side: 'sell', reduceOnly: true }),
    says: [{ ...sell, reduceOnly: true }],
  },
  {
    what: 'the ticket offers 10 contracts at 61000',
    send: perpTicket({ side: 'sell', type: 'limit', limitPrice: '61000' }),
    says: [{ ...sell, type: 'limit', price: 61000 }],
  },
  {
    what: 'the ticket closes if it falls to 57000',
    send: perpTicket({
      side: 'sell',
      type: 'stop',
      stopPrice: '57000',
      reduceOnly: true,
    }),
    says: [{ ...sell, reduceOnly: true, waitsFor: 57000 }],
  },
  {
    what: 'the assistant buys 0.01 BTC',
    send: assistant({ side: 'buy', type: 'market' }),
    says: [buy],
  },
  {
    what: 'an outside agent buys 0.01 BTC',
    send: agent({ side: 'buy', type: 'market', size: 0.01 }),
    says: [buy],
  },
  {
    what: 'an outside agent that need not ask buys 0.01 BTC',
    send: agentAlone({ side: 'buy', type: 'market', size: 0.01 }),
    says: [buy],
  },
  { what: PERP_BOT, send: bot, says: [] },
  {
    what: 'a plan opens at 3x and rests both exits',
    send: (venue, mode) =>
      plan('bracket', {
        amount: contractsFor(venue.contract),
        tgtCcy: 'base_ccy',
      })(venue, mode),
    // Not 5x again: a leverage the account already has is not sent twice.
    says: [
      { ...buy, leverage: 3 },
      { ...sell, reduceOnly: true, waitsFor: 58200 },
      { ...sell, reduceOnly: true, waitsFor: 63000 },
    ],
  },
  {
    what: DRAWN_NOW,
    send: drawn({ side: 'buy' }, AROUND),
    says: [
      buy,
      { ...sell, reduceOnly: true, waitsFor: 58200 },
      { ...sell, reduceOnly: true, waitsFor: 63000 },
    ],
  },
  {
    what: DRAWN_SHORT,
    send: drawn(
      { side: 'sell', limitPrice: '61000' },
      { stop: '62500', target: '57000' },
    ),
    says: [
      {
        ...sell,
        type: 'limit',
        price: 61000,
        exits: { stop: 62500, target: 57000 },
      },
    ],
  },
]

const BUYS_FOR = 'the ticket buys for 600'
const SELLS_FOR = 'the ticket sells for 600'
const STOP = 'the ticket sells if it falls to 57000'
const PLANS = [
  'a plan buys for 600 and rests both exits',
  'a plan buys 0.01 BTC and rests both exits',
  DRAWN_NOW,
]
/** These take a stop loss and a take profit along with an order. */
const TAKES_EXITS = new Set([
  'okx',
  'bybit',
  'okx-futures',
  'bybit-futures',
  'hyperliquid',
])

const refuses = (reason: string, ...whats: Array<string>) =>
  Object.fromEntries(whats.map((what) => [what, reason]))

const NO_MONEY_BUY = refuses(
  'does not accept quote-denominated market buys',
  BUYS_FOR,
  PLANS[0],
)
const NO_MONEY_SELL = refuses(
  'does not accept quote-denominated market sells',
  SELLS_FOR,
)
/** The same in the words of our own library. */
const NO_MONEY_ON_SALE = refuses(
  'takes no size in money for this order',
  SELLS_FOR,
)
const NO_STOP = {
  ...refuses('does not support trigger (TP/SL) orders', STOP),
  ...refuses('no exchange-native trigger orders', ...PLANS),
  ...refuses('never', DRAWN_NOW, DRAWN_BID),
}
/** A bot knows amounts of the asset and no contracts, so it may not trade. */
const NO_BOTS = refuses('takes the size of this order in contracts', PERP_BOT)

/**
 * What an exchange cannot do. It has to say so, with nothing sent. Everything
 * that is not here has to arrive.
 */
const REFUSALS: Record<string, Record<string, string>> = {
  bitfinex: { ...NO_MONEY_BUY, ...NO_MONEY_SELL },
  bitget: NO_MONEY_ON_SALE,
  coinbase: {
    ...NO_MONEY_ON_SALE,
    ...refuses('takes no stop or target that goes at market', STOP),
  },
  cryptocom: { ...NO_MONEY_BUY, ...NO_MONEY_SELL },
  gate: NO_MONEY_ON_SALE,
  kraken: NO_MONEY_ON_SALE,
  mexc: {
    ...NO_STOP,
    ...NO_MONEY_ON_SALE,
    ...refuses('takes no stop or target', STOP),
  },
  upbit: { ...NO_MONEY_SELL, ...NO_STOP },
  ...Object.fromEntries(PERPS.map(({ market }) => [market, NO_BOTS])),
}
/** Its practice accounts are of a newer kind, which takes this one. */
const REFUSED_LIVE: Record<string, Record<string, string>> = {
  htx: NO_MONEY_ON_SALE,
}
const REFUSED = Object.fromEntries(
  connectors.map(({ market }) => [
    market,
    {
      // Pairlens cannot place exits for an order that fills tomorrow.
      ...(TAKES_EXITS.has(market)
        ? {}
        : refuses('market-only', DRAWN_BID, DRAWN_SHORT)),
      ...REFUSALS[market],
    },
  ]),
)

/** Where one exit cancels the other, both go out as one order. */
const EXITS_AS_ONE = Object.fromEntries(
  PLANS.map((what) => [
    what,
    [buy, { ...sell, waitsFor: 58200, target: 63000 }],
  ]),
)

const WITH_THE_ORDER = {
  [DRAWN_NOW]: [{ ...buy, exits: { stop: 58200, target: 63000 } }],
}

/** What arrives in another form, and does the same. */
const INSTEAD: Record<string, Record<string, Array<Said>>> = {
  okx: EXITS_AS_ONE,
  'okx-futures': WITH_THE_ORDER,
  'bybit-futures': WITH_THE_ORDER,
  hyperliquid: WITH_THE_ORDER,
  binance: EXITS_AS_ONE,
  coinbase: EXITS_AS_ONE,
  // Bitfinex has no order that waits for a gain. A limit at the target is one.
  bitfinex: {
    ...Object.fromEntries(
      PLANS.slice(1).map((what) => [
        what,
        [
          buy,
          { ...sell, waitsFor: 58200 },
          { ...sell, type: 'limit', price: 63000 },
        ],
      ]),
    ),
  },
}

/**
 * KuCoin looks an order over on paper, and has no way to do that for coins that
 * wait for a price. It says so, once it has looked at the purchase before them.
 */
const LOOKS_AT_NO_TRIGGER = { kucoin: 'not do that for one with a trigger' }

describe.each([
  ...SPOT.map((venue) => [venue.market, venue, SPOT_ASKS] as const),
  ...PERPS.map((venue) => [venue.market, venue, PERP_ASKS] as const),
])('%s', (market, venue, asks) => {
  for (const mode of ['live', 'paper'] as const) {
    test.each(asks.map((ask) => [ask.what, ask] as const))(
      `${mode}: %s`,
      async (what, { send, says }) => {
        const error = await send(venue, mode)
        const reasons = [
          REFUSED[market]?.[what],
          mode === 'live' && REFUSED_LIVE[market]?.[what],
          mode === 'paper' && NO_PAPER.has(market) && NOWHERE_TO_PRACTISE,
        ].filter(Boolean) as Array<string>
        if (reasons.length > 0) {
          expect(reasons.filter((said) => error?.includes(said))).not.toEqual(
            [],
          )
          expect(heard(venue)).toEqual([])
          return
        }
        const onlyLooked = mode === 'paper' && ONLY_LOOKED_AT.has(market)
        const orders = INSTEAD[market]?.[what] ?? says
        const waiting = orders.findIndex(({ waitsFor }) => waitsFor)
        const noTrigger =
          onlyLooked && waiting >= 0
            ? (LOOKS_AT_NO_TRIGGER as Record<string, string>)[market]
            : undefined
        if (noTrigger) expect(error).toContain(noTrigger)
        else expect(error).toBeUndefined()
        expect(heard(venue)).toEqual(
          (noTrigger ? orders.slice(0, waiting) : orders).map(
            ({ leverage, ...order }) => ({
              ...order,
              // Setting it would change the account it is only looked at with.
              ...(leverage && !onlyLooked ? { leverage } : {}),
              paper: mode === 'paper',
            }),
          ),
        )
      },
    )
  }
})

test.each(connectors.map((venue) => [venue.market, venue] as const))(
  'an order waiting at %s can be cancelled after a swap',
  async (market, { pair, sent }) => {
    const orderId = '1234567890'
    // On paper some keep no orders, so there is nothing to take back.
    upsertOrderEvent({
      orderId,
      market,
      pair,
      side: 'buy',
      type: 'limit',
      size: '0.01',
      price: '50000',
      fillSize: '0',
      avgPrice: '0',
      mode: 'live',
      status: 'live',
      fee: '0',
      feeCcy: '',
      ts: Date.now(),
      account: { credentialId: account('live').id },
    })
    expect(
      await cancelAfterASwap(app, { market, pair, orderId }),
    ).toBeUndefined()
    // Some ask twice: over the socket, and where that fails by REST.
    expect(sent).not.toEqual([])
    for (const { path, body } of sent) {
      expect(`${path} ${JSON.stringify(body)}`).toContain(orderId)
    }
  },
)
