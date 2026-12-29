# Adding an exchange

An exchange is one file in `src/exchanges/`. It describes the exchange and does nothing: no connection, no timer, no memory. The core does all of that, for every exchange in the same way. `src/format.ts` is the whole of what a file can say, and `src/exchanges/hyperliquid.ts` is a complete one to read next to this page.

If you catch yourself keeping something in a variable of your file, stop. Either the core does it already, or the format is missing something, and then the format is what should grow.

## 1. Read the exchange's own documentation

Not another library's code. Other libraries carry their own guesses, and their license comes along with their lines. Put the address of the documentation at the top of your file, and below it what you found out that is not obvious.

Then look at real messages before you write anything. Documentation is often a little out of date, and a recording never is.

## 2. Requests

A request is an `Ask`: where it goes, what it costs, and how to read the answer.

```ts
book: ({ id }) => ({
  to: `/api/v3/depth?symbol=${id}&limit=1000`,
  weight: 50,
  read: ({ bids, asks, lastUpdateId }) => ({
    whole: true,
    bids: bids.map(level),
    asks: asks.map(level),
    seq: lastUpdateId,
  }),
}),
```

The core keeps within `budget`, waits when the exchange says it is busy, gives up after 15 seconds and shares one answer between everybody who asked the same thing.

`read` only sees good answers. Many exchanges say no with a status of 200 and a code in the body. That is what `refusal` is for: it turns the exchange's codes into one of the kinds in `src/errors.ts`.

Long numbers are safe. An order number with more digits than JavaScript can hold arrives as text.

## 3. Sockets

A `Topic` is one thing to hear about. Its `name` has to be the same that your `read` gives back as `on`: that is how news finds whoever asked for it.

```ts
sockets: {
  public: {
    url: () => 'wss://ws.example.com/v1',
    ping: { everyMs: 20_000, frame: () => 'ping' },
    room: 30,
    join: (asks) => [JSON.stringify({ op: 'subscribe', args: asks })],
    leave: (asks) => [JSON.stringify({ op: 'unsubscribe', args: asks })],
    read: (frame) => frame === 'pong' ? ['pong'] : [...],
  },
},
```

`read` turns one frame into any number of news. A frame that says nothing worth hearing is an empty list.

How exchanges differ, and what you write for it:

| The exchange                                        | You write                                                |
| --------------------------------------------------- | -------------------------------------------------------- |
| hands out an address and a token first (KuCoin)     | `url` answers with an `Ask`                              |
| wants you to wait for a hello                       | `waits: true`, and `read` answers `'ready'`              |
| pings you, and hangs up without an answer (HTX)     | `line.answer(...)` in `read`, and `silenceMs`            |
| takes only so many topics per connection (MEXC: 30) | `room`                                                   |
| takes only so many messages a second (Binance)      | `pace`, and `perFrame` if topics share one               |
| speaks in channel numbers (Bitfinex)                | `line.notes`, a map that lives as long as the connection |
| packs its frames                                    | `inflate` or `unpackText` from `src/core/inflate.ts`     |
| refuses a topic                                     | `{ on, refused: 'its own words' }`                       |

## 4. Order books

Books go wrong quietly: a change gets lost, and from then on everybody looks at prices that are not there. So say everything the exchange gives you to check with, and the core does the rest.

| The exchange sends                                   | You write                                              |
| ---------------------------------------------------- | ------------------------------------------------------ |
| the whole book every time                            | `whole: true`                                          |
| the whole book once, then changes                    | `whole: true` on the first                             |
| only changes (Binance)                               | `whole` in `watchBook`, the request for the whole book |
| a number for each message                            | `seq`                                                  |
| the number that came before (OKX, Binance futures)   | `after`                                                |
| the first and last number a message covers (Binance) | `from` and `seq`                                       |
| a checksum (Kraken)                                  | `checksum` on the news and in `watchBook`, with `keep` |
| levels to drop by their place (Hyperliquid)          | `gone`                                                 |

When a number is missing, the core asks for the book again and keeps the last good one on screen until it has it.

## 5. Things you do not have to do

Turn contracts into coins: give the market a `contractSize`. Sort anything. Drop what came twice. Fill quiet minutes: set `writesQuiet` when the exchange's own history has them. Reconnect. Count requests.

## 6. Test it on what the exchange really said

Record a minute of real frames into `src/__tests__/frames/`, without anything that names an account. Then test two things.

**What you read.** Prices, sides, times, sizes. Check the side of a trade twice: some exchanges name the side of the one who was already waiting in the book, and you want the one who came along.

**The book against the exchange itself.** Record its whole book next to its changes, and compare the two at the same moment, level by level. `hyperliquid.test.ts` does it. A book that merely looks right is not a test.

Then watch it live for a while: the number of messages, whether bid and ask ever cross, and how old the prices are when they arrive.
