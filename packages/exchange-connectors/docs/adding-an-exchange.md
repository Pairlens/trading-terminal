# Adding an exchange

An exchange is one file in `src/exchanges/`, with a second one for accounts and orders. It describes the exchange and does nothing: no connection, no timer, no memory. The core does all of that, for every exchange in the same way. `src/format.ts` is the whole of what a file can say, and `src/exchanges/hyperliquid.ts` is a complete one to read next to this page.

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

An exchange with coins and futures says both in `kinds`, and everything that has a list gets told which kinds somebody wants. A list that takes several requests is an `Asks`: `asks` with the requests, and `read` with all of their answers at once.

A list that comes in pages has a `next` on its `Ask`, which reads where the next page is, and `read` gets all of them. It is told where the page came from too, for an exchange whose answers do not say which page they are (Gate). One page that fails is no list, because half of it would look like all of it. When the first answer says what else there is to ask, such as the pairs that have open orders at KuCoin, that is `more` on the `Asks`.

Its names are not always everybody's. An exchange may have given a name to one coin years ago that belongs to another one today, and then the chart of the one stands under the name of the other. Hold your list next to the one of another library: the pairs that only one of them has are the ones to look at. Kraken's `LUNA` was found that way. It goes the other way too: a name that was once taken may be free by now.

How it wants a price written is the market's `price`: a `step`, so many `decimals`, or so many `figures` that count. With figures a whole number is always fine, unless you say `wholeToo` (Bitfinex cuts 123456 down to five figures as well). Where the step grows with the price (Upbit), it is a `ladder`: from which price on, and which step. An exchange that rounds an order without a word is the reason to look twice here.

Candles it does not have go into `folds`, with the ones they are made of: `{ '2h': '1h' }`. Where only some markets are without them, such as the shares at Bitget, that is `foldsOf`. When its days do not begin at midnight UTC say so in `daysBegin`, or a day made of its hours begins at another time than its own days do.

When the last candles come in bigger pages than the past, or long ones in smaller pages than short ones, `candlesPerAsk` is a function (Bitget). When what it answers about a price is not what its stream says, such as a change since midnight in place of one over 24 hours, `hearsTickers` has the core listen for a moment and not ask.

What a price did in 24 hours is `change24h`. When an exchange tells the price of a day ago in its place, or tells it in a list and never in its stream (Polymarket), give `dayAgo` and the core works out the rest from the newest price.

An exchange whose past is asked for by the clock and leaves out every candle without a trade (Coinbase) has `pagesAreTime`. Without it the core takes an empty page for the end of all history, and there it may only be a quiet night. One without a stream of candles leaves `watchCandles` out, and the core makes them of the trades. The history has the last word on each of them.

A header that goes on every request is `headers`. One answer that a web page may not read has `needsApp: true` on its `Ask` (or what a page should get in its place, when the rest is worth having without it), and an exchange that lets no page read anything has it on the file. One that a page may read, but not when it says no (Crypto.com), has `hidesNo`, and people get a sentence that says both. Where a page may only read another list of the markets (Coinbase), the second thing `markets` gets says whether one is asking.

A practice site that takes other questions than the real one (HTX), or has other markets at the same address (Bitfinex), has them in `atPractice`. Whatever is not in there is as it is everywhere.

Some rules are written nowhere, such as how long an order at Gate may wait. `orElse` on an `Ask` gets the words of the no and says what to ask in its place, or what to take for the answer. It is only for a no: what may have been done is never asked twice. And where an exchange tells nothing from before some day, `candles` is null for such a page.

The core keeps within `budget`, waits when the exchange says it is busy (and asks again by itself when that is over within three seconds, orders never), gives up after 15 seconds and shares one answer between everybody who asked the same thing.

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

| The exchange                                        | You write                                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| hands out an address and a token first (KuCoin)     | `url` answers with an `Ask`                                                                     |
| hands out one that runs out (Binance futures)       | the same, with `againEveryMs` in what it reads                                                  |
| gives a new one each time you ask (MEXC)            | `keep` next to it, the request to go on with the one there is                                   |
| wants you to wait for a hello                       | `waits: true`, and `read` answers `'ready'`                                                     |
| pings you, and hangs up without an answer (HTX)     | `line.answer(...)` in `read`, and `silenceMs`                                                   |
| takes only so many topics per connection (MEXC: 30) | `room`                                                                                          |
| takes only so many messages a second (Binance)      | `pace`, and `perFrame` if topics share one                                                      |
| forgets what it was asked before (Upbit)            | `replaces: true`, and `join` gets every topic there is each time                                |
| speaks in channel numbers (Bitfinex)                | `line.notes`, a map that lives as long as the connection. `join` and `leave` get it too         |
| packs its frames                                    | `inflate` or `unpackText` from `src/core/inflate.ts`. A gzip file is unpacked before you see it |
| sends Protocol Buffers and not JSON (MEXC)          | `Packed` from `src/core/protobuf.ts`, which reads a field by its number                         |
| refuses a topic                                     | `{ on, refused: 'its own words' }`                                                              |
| hangs up for maintenance and says so (OKX)          | `{ lost: 'its own words' }`                                                                     |
| counts its messages, and one is missing (Coinbase)  | `{ lost: ... }` too, with the last number in `line.notes`                                       |
| wants a signature before anything else (OKX)        | `signIn`, then `'ready'`, or `{ denied: 'why not' }`                                            |
| wants a token in every message (Kraken)             | `token` next to `url`. `join`, `leave` and `frame` get it in their badge                        |
| takes one topic of a kind for each pair (Kraken)    | a socket by itself for each, with the same address                                              |

## 4. Order books

Books go wrong quietly: a change gets lost, and from then on everybody looks at prices that are not there. So say everything the exchange gives you to check with, and the core does the rest.

| The exchange sends                                      | You write                                              |
| ------------------------------------------------------- | ------------------------------------------------------ |
| the whole book every time                               | `whole: true`                                          |
| the whole book once, then changes                       | `whole: true` on the first                             |
| only changes (Binance)                                  | `whole` in `watchBook`, the request for the whole book |
| a number for each message                               | `seq`                                                  |
| the number that came before (OKX, Binance futures)      | `after`                                                |
| the first and last number a message covers (Binance)    | `from` and `seq`                                       |
| a checksum (Kraken)                                     | `checksum` on the news and in `watchBook`, with `keep` |
| levels to drop by their place (Hyperliquid)             | `gone`                                                 |
| changes behind the end of the book you got (Binance)    | `upTo`, how many levels that book had at most          |
| a checksum over digits a computer may not hold (Kraken) | `null` out of `checksum` when it cannot be known       |

When a number is missing, the core asks for the book again and keeps the last good one on screen until it has it.

## 5. Accounts and orders

This is the part where a mistake costs somebody money, so the core reads and checks an order before your file sees it. `place` gets an `OrderOut`: the market is found, the size is counted the way the exchange counts it, prices and sizes are text in steps the exchange takes. Write down what is there. When something seems to be missing, never fill it in: the core refuses, or the format grows.

| The exchange                                                                     | You write                                                                                                           |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| has keys made of other parts than a key and a secret                             | `keyFields`, and `keyTrouble` for one that looks wrong                                                              |
| says what a key may do                                                           | `checkKey`, which reads a sentence when it cannot trade                                                             |
| reads some orders otherwise on old accounts (ByBit)                              | `checkFirst`, and `checkKey` is asked before those                                                                  |
| takes our order id only in a form of its own                                     | `ownId`. The same id has to give the same answer                                                                    |
| has no market orders, only limits that fill at once                              | `worstPrice`, and the core works the price out                                                                      |
| has no market order for some of them (Gate)                                      | `for` in `worstPrice`, which says for which                                                                         |
| takes a price only so far from the last one (MEXC)                               | `market` in `worstPrice` as a function of the market                                                                |
| takes a size in money for some orders                                            | `takesMoney`                                                                                                        |
| only takes a stop that closes something                                          | `triggersClose`                                                                                                     |
| has stops and nothing that takes a profit (Bitfinex)                             | a limit order at the target. It waits in the book and does the same                                                 |
| takes no stop and no target at all (MEXC)                                        | `noTriggers`                                                                                                        |
| is told a price to wait for and not from which side (Bitget)                     | `triggersByPrice`. The core looks where the price is, and refuses one that was passed                               |
| has no stop that goes at market (Coinbase)                                       | `triggersAreLimits`, and the core asks for a limit price                                                            |
| has one that sells and none that buys (Gate)                                     | `triggersAreLimits: 'buy'`                                                                                          |
| gives a stop no id of ours (Gate)                                                | `triggersAreNameless`. One whose answer got lost may be there, and nobody can tell                                  |
| takes a stop and a target along with the order                                   | `takesExits`, and `butNot` when it refuses only those                                                               |
| takes a stop and a target as one order (OKX, Coinbase)                           | `takesPairs`, and `otherTrigger` in `place`                                                                         |
| keeps orders that wait on a list of their own (OKX)                              | several places in `cancel` and `order`                                                                              |
| gives a stop a new number when it goes off (OKX, Gate)                           | `nowId`, and `id` stays the first one                                                                               |
| tells of that only a moment later (Binance futures)                              | `linksLater` as well                                                                                                |
| gives it a new number and never says which (KuCoin)                              | `became`, the places where our own id may have gone on                                                              |
| says that number in a list of its own (Bitget)                                   | `became` as well. An answer without a `state` is only the number, and the core looks it up                          |
| tells of an order only with something else next to it (Bitget)                   | an `Asks` in place of an `Ask` in `order`                                                                           |
| has two kinds of account under one kind of key (KuCoin, Gate)                    | `otherKind`: how to tell, and a second account file for it                                                          |
| wants the number of the account in its requests (HTX)                            | `about`. What it reads is in `key` from then on                                                                     |
| has no account yet for a key that is fine (Polymarket)                           | a sentence in place of the answer of `about`. It becomes an error of the kind `no-account`                          |
| needs several of those, one after the other (Polymarket)                         | a list of them in `about`. Each one sees in `key` what the ones before it read                                      |
| is signed for with a wallet (Hyperliquid, Polymarket)                            | `signHash` and `typedHash` from `core/wallet.ts`. Whoever uses the library can hand in the key as a function        |
| gives an order a number that can be worked out before it leaves (Polymarket)     | `numberOf`. An answer that got lost is looked up by it, and `ownId` is not needed                                   |
| wants a worst price from whoever buys at market (Polymarket)                     | `walksBook`: how far it may go. `worth` and `gets` in `place` are what the book said a moment ago                   |
| tells of a trade first and of its fee later (HTX)                                | the fill twice under one `id`, the first time with `fee: null`                                                      |
| tells of past orders one market at a time (Binance)                              | `pastOrdersOf` and not `pastOrders`                                                                                 |
| takes several requests to change the leverage                                    | all of them in `setLeverage`, in order                                                                              |
| takes an order over its connection (Kraken Futures)                              | a `Say` in place of an `Ask`, in `place`, `cancel` and `setLeverage`                                                |
| lets no web page send it a key, but lets one sign in on its connection (Bitvavo) | a `Say` for everything about the account, also for its balances and orders. Its `orElse` says which no is an answer |
| answers that an order arrived, and no more (Crypto.com)                          | that answer as the number of the order. What became of it comes with the account's news                             |
| answers a question only to whoever listens (Kraken Futures)                      | a `Look` in place of an `Ask`: a topic, and what in its news is the answer                                          |
| has no test network, and looks an order over (Kraken)                            | `tryOut`. A paper account sends that and nothing else. A sentence in its place says why not                         |
| wants a number in every signature that grows (Kraken)                            | `inTurn`, and `again: true` on the refusal of one that came too late                                                |
| locks everybody out who goes on trying a wrong key (Kraken)                      | `retryAfterMs` on the refusal of that key, and it is left alone until then                                          |
| calls a market by another name in its answers (Kraken)                           | `marketNames`                                                                                                       |
| says a fee without its currency (Kraken)                                         | `quoteFee`, when it is in what the pair is priced in                                                                |
| forgets orders that ended without a trade (Kraken Futures)                       | `forgets`, or `'waiting'` when it is only stops that never went off                                                 |
| forgets orders some time after they ended (HTX)                                  | `forgets: 'later'`                                                                                                  |
| isolates every position whose leverage was set (Kraken Futures)                  | `leverageIsolates`                                                                                                  |
| sends its open orders again and again                                            | `streamsOpenOrders`. Without it the core asks for them                                                              |
| tells of orders only to a program with a key in a header (Upbit)                 | `asksEveryMs` and an empty `watch`. The core asks for the open ones and tells what changed                          |
| is several companies, and a key belongs to one (OKX)                             | `where.region` in `sign`, and in the address of sockets                                                             |
| lets no web page read what it answers to a key                                   | `needsApp`, which may look at the region                                                                            |
| sets isolated or cross on each order                                             | `onlyCross`                                                                                                         |
| wants the leverage of its market on each order (KuCoin Futures)                  | `leverageOnOrder`, and `leverage` in `place` is what is set                                                         |
| pays for coins and futures out of one pot (KuCoin, unified)                      | `isShared` on the balances of its futures                                                                           |
| sets isolated or cross for a whole account (ByBit)                               | `isolatesAll`                                                                                                       |
| tells of an order without the price it filled at                                 | `fills`                                                                                                             |
| tells of an order without what it cost (KuCoin)                                  | `fillsOf`, which is asked once when the order is over                                                               |
| needs several answers to say how much money there is                             | several `asks` in `balances`, `positions`, `leverage`                                                               |

`sign` puts the signature on a request that has `signed: true`. It gets a time that is never the same twice, so it does for a number that may be used once.

When an order is not where you looked, say `gone` in `refusal`. That is not a no: the core looks in the next place, and what a cancel came too late for is told apart from what went wrong.

Four rules, for every exchange:

- **Nothing of ours goes into an order.** No broker code, no referral, no fee. If the exchange has a field for it, a test says that it is empty.
- **A no is a no in the exchange's own words.** People can do something with "Insufficient margin" and nothing with "error 3".
- **An empty answer means that there is nothing.** When you cannot tell, throw.
- **Test the signature against the exchange's own library**, run apart from ours, on orders of every kind. A signature that is almost right is refused, and one over the wrong words is worse.

## 6. Where people trade on questions

A prediction market (Kalshi, Polymarket) is an exchange like the others with one thing turned around: there are far too many markets to list. So its file has `outcomes` in place of `markets`, and `kinds: ['outcome']`.

- **Each answer is a market.** "Will it rain?" has two, Yes and No, each with an `id` you make out of the exchange's own names. `outcome` on the market says what it is the answer to, when it ends and what it paid. A price is between 0 and 1, so its rule says `below: '1'`.
- **`outcomes.named` finds them by those names.** It is a list of places, asked one after the other, because some exchanges put what is over somewhere else. What comes along in an answer is kept, so put everything in it that you have.
- **People keep names of their own.** An app that wrote down another name for an answer long ago hands in `outcomeId`, which turns it into yours.
- **`outcomes.events` finds what there is**: what is busy, a word, a category, a series, one event. When it takes several requests and some answers are better than none, say `evenSome: true`.
- **Where only one side has a book** (Kalshi), the other side is worked out from it: a purchase of No at 0.40 is a sale of Yes at 0.60.

| The exchange                                                    | You write                                                                                                            |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| streams nothing to somebody without a key (Kalshi)              | `asksEveryMs`, and none of the `watch...`. The core asks, tells what changed and waits longer when it gets no answer |
| has a history of prices and not of trades (Polymarket)          | `watchPrices`, and the core makes the newest candles of those. They have no volume                                   |
| takes limit orders and nothing else (Kalshi)                    | `onlyLimits`                                                                                                         |
| shows an order in its lists only a while after it came (Kalshi) | `tellsLate`. An answer that got lost is `unknown` then, and never "it did not arrive"                                |

## 7. Things you do not have to do

Turn contracts into coins: give the market a `contractSize`, and say `dayInCoins` when the volume of a day comes in coins already. Sort anything. Drop what came twice. Fill quiet minutes: set `writesQuiet` when the exchange's own history has them, or a function when that depends on the market. Reconnect. Count requests. Look for an order whose answer got lost. Say that the account's messages stopped, or came back.

## 8. Test it on what the exchange really said

Record a minute of real frames into `src/__tests__/frames/`, without anything that names an account. Then test two things.

**What you read.** Prices, sides, times, sizes. Check the side of a trade twice: some exchanges name the side of the one who was already waiting in the book, and you want the one who came along.

**The book against the exchange itself.** Record its whole book next to its changes, and compare the two at the same moment, level by level. `hyperliquid.test.ts` does it. A book that merely looks right is not a test.

Then watch it live for a while: the number of messages, whether bid and ask ever cross, and how old the prices are when they arrive.

## 9. Place a real order

Nobody has ever sent the requests you just wrote. Before anybody trades with them, every kind of order goes once to the exchange's test network, with a key of a demo account: placed, found among the open orders, heard of, cancelled, filled, closed again. Believe the exchange and not the answer to your own request.

In the Pairlens repository `bun run rehearse okx --country ES` does all of it and prints what went through. An exchange that has no test network gets the smallest orders it takes, by hand, from somebody who agreed to spend the money. Where it looks an order over (`tryOut`), have it look at every kind first.
