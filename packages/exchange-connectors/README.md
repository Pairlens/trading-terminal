# Fast Exchange Connectors

One way to talk to every exchange: live prices, order books, trades, candles, accounts and orders, in the browser, on a server and in a desktop app. Its one dependency is [noble](https://paulmillr.com/noble/), for signatures.

Early days. **OKX**, **Binance**, **ByBit**, **Kraken** and **KuCoin** (with spot and perpetual futures), **Hyperliquid**, **Coinbase**, **Gate**, **MEXC**, **Bitget**, **HTX**, **Crypto.com**, **Bitfinex**, **Upbit** and **Bitvavo** work, from their prices to their orders, and so does **Kalshi**, where people trade on what happens next. Every exchange in [Pairlens](https://pairlens.finance) runs on it. Polymarket comes next, and then it gets a repository and an npm package of its own.

## A live order book

```ts
import { createExchange } from '@pairlens/fast-exchange-connectors'
import { hyperliquid } from '@pairlens/fast-exchange-connectors/hyperliquid'

const exchange = createExchange(hyperliquid)

const stop = exchange.watchBook(
  { base: 'BTC', quote: 'USDC' },
  ({ bids, asks }) => {
    console.log(bids[0], asks[0])
  },
)
```

You get a whole book, sorted, every time it changes. Behind that one call the library finds the market, opens a connection, asks for the book, puts the changes into it and checks that none went missing. When one did, or when your laptop slept, it repairs the book and tells you nothing, because there is nothing for you to do.

## Candles without holes

```ts
exchange.watchCandles(
  { base: 'ETH', quote: 'USDC' },
  '1m',
  ({ whole, candles }) => {
    // whole: the first call has all of the history
    // after that: only the candles that changed
  },
)
```

History and stream are joined for you. After a lost connection the missing minutes are fetched and arrive in order.

## An order

```ts
const practice = createExchange(hyperliquid, { paper: true })
const account = practice.connect({
  key: { address: '0x…', privateKey: '0x…' },
})

const answer = await account.placeOrder({
  id: 'my-first-order',
  mode: 'paper',
  market: { base: 'BTC', quote: 'USDC' },
  side: 'buy',
  type: 'limit',
  price: '50000',
  size: { coins: '0.001' },
  exits: { stop: '48000' },
})
```

An answer is one of three. `accepted` has the exchange's number for the order. `refused` says why, in the exchange's own words. `unknown` means that the line went dead and the exchange could not be asked afterwards either, so look before you send it again. Before you get that one, the library has already looked for your order by its id.

`watchOrders` tells you what happens to it from then on.

## What will happen next

A prediction market has more questions than anybody would load, so you search for them. Each answer to a question is a market of its own, with a name you can keep.

```ts
import { kalshi } from '@pairlens/fast-exchange-connectors/kalshi'

const exchange = createExchange(kalshi)
const [event] = await exchange.events({ text: 'fed rate' })
const [question] = event.markets
const [yes] = question.outcomes

exchange.watchBook({ outcome: yes.id }, ({ asks }) => {
  console.log(question.title, asks[0])
})
```

A price is what one contract costs, between 0 and 1. It pays 1 when that answer turns out to be right, and nothing when it does not. Orders, candles and trades work as they do everywhere else.

## What it promises

- **Nothing is added to your orders.** No broker code, no referral and no fee of ours. A test reads what leaves, and compares the signature with the exchange's own library.
- **An order says everything, or it does not leave.** Paper or live, coins or contracts or money, market or limit. Nothing is guessed and nothing is rounded. `fitPrice` and `fitSize` round for you when you ask them to, before the order.
- **Prices and sizes are text.** A computer's 0.1 + 0.2 has no place in an order.
- **Your key stays with you.** It signs, and it is in no message, no error and no address.
- **Unknown is `null`, never 0.** An exchange that does not say its 24 hour high does not get one made up.
- **A read that failed throws.** An empty list means that there is nothing, not that nobody answered. Every error has a `kind` you can act on: `busy`, `region`, `unlisted`, `network` and a few more.
- **Sizes are in coins**, also where an exchange counts in contracts.
- **You own the network.** Hand in your own `fetch` and sockets, for a proxy, a recording or a desktop app.

## Small on purpose

Connections, books, candles, budgets and repairs are written once, in `src/core`. An exchange is one file that only describes how its messages are spelled. Hyperliquid's prices are about 330 lines and its accounts 480, OKX's are 460 and 580. So a fix in the core is a fix for all of them, and most of the work of adding an exchange is reading its documentation: [Adding an exchange](docs/adding-an-exchange.md).

## License

MIT
