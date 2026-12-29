# Fast Exchange Connectors

One way to talk to every exchange: live prices, order books, trades and candles, in the browser, on a server and in a desktop app. No dependencies.

Early days. **Hyperliquid** works, OKX is next, and orders follow after prices. It is what [Pairlens](https://pairlens.finance) is moving to, one exchange at a time, and it gets a repository and an npm package of its own once a few more run on it.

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

## What it promises

- **Nothing will be added to your orders.** They are not in here yet. When they are, they carry no broker code, no referral and no fee of ours, and a test reads what leaves for every exchange.
- **Unknown is `null`, never 0.** An exchange that does not say its 24 hour high does not get one made up.
- **A read that failed throws.** An empty list means that there is nothing, not that nobody answered. Every error has a `kind` you can act on: `busy`, `region`, `unlisted`, `network` and a few more.
- **Sizes are in coins**, also where an exchange counts in contracts.
- **You own the network.** Hand in your own `fetch` and sockets, for a proxy, a recording or a desktop app.

## Small on purpose

Connections, books, candles, budgets and repairs are written once, in `src/core`. An exchange is one file that only describes how its messages are spelled. Hyperliquid's is about 320 lines. So a fix in the core is a fix for all of them, and most of the work of adding an exchange is reading its documentation: [Adding an exchange](docs/adding-an-exchange.md).

## License

MIT
