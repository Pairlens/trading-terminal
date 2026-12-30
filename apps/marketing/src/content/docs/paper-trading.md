---
title: Paper trading
searchTitle: 'Paper trading: practise without money'
description: Practising without money at risk. The three kinds of paper trading in Pairlens, what each one actually simulates, and the one thing none of them can model.
group: traders
parent: trading
order: 4
eyebrow: For traders
updated: 30 DEC 2026
readTime: 4 min read
---

## Why rehearse at all

Trading has two separate skills, and paper trading only teaches one of them.

The first is mechanical: knowing what a market order does to your fill, where a
position shows up afterwards, which button closes it, whether your key has the
right permissions, and what happens when you fat-finger a size. Practice
teaches this perfectly, and getting it wrong with real money is expensive and
completely avoidable.

The second is emotional: staying disciplined when it is your money. Paper
trading cannot teach that, because nothing is at stake. Traders who are
brilliant on paper and reckless live are not a myth.

So use paper trading for the mechanics, then start live with sizes small enough
that the emotions stay quiet.

"Paper" means three different things in Pairlens depending on where you are, and
they simulate different amounts of reality.

## 1. A paper credential

When you connect an exchange, you choose **Paper** or **Live**. **Paper**
points at that exchange's own practice environment, using demo keys you generate
on the venue's own site. Coinbase, Kraken, KuCoin and MEXC work differently, and
they are [further down](#exchanges-that-only-look-orders-over).

This is the most faithful rehearsal available, because it is barely a
simulation. Orders are really submitted, the exchange really matches them, and
you find out whether your key permissions, minimum order sizes and decimal
precision are right before real money is involved.

Alpaca is the easiest place to start: free practice keys in minutes. Kalshi has
a practice site too, [with keys of its own](/docs/prediction-markets#connecting-kalshi),
and so do Binance, ByBit, OKX and Hyperliquid
for [perpetual futures](/docs/cex-futures). For Binance, create the practice keys in
its demo trading, at [demo.binance.com](https://demo.binance.com). One key does for
coins and futures. ByBit's come from [testnet.bybit.com](https://testnet.bybit.com),
which has accounts of its own, and one does for both as well. For Gate, make an API v4 key
at gate.com and choose **Testnet** as its account. For Bitget, switch to **Demo** mode at
bitget.com and make a **Demo API key** there. For HTX, switch to **Demo Trading** at htx.com
and make a key there, which works in the desktop app. For Bitfinex, make a **paper trading
sub-account** and a key inside it: it comes with pretend money for a dozen pairs, such as
`BTC-USD` and `ETH-USD`, at prices of their own. For Hyperliquid,
[make an API wallet on its test network](/docs/cex-futures#hyperliquid). Crypto.com has a
sandbox too, but only for companies it invites, so most people cannot get a key for it.

Not every venue offers one. On-chain wallets and Polymarket are live only,
because the contracts being signed against are the real ones. Bitvavo
has no practice environment either. Asking for a paper
credential there is refused with a message rather than quietly sent to
production. An exchange that is
[closed where you live](/docs/connect-an-exchange#closed-where-you-live) takes no
practice account from you either.

### Exchanges that only look orders over

Coinbase, Kraken, KuCoin, MEXC and Upbit have no practice site you can trade on. Kraken's
demo for futures closed in July 2026, and Coinbase's sandbox answers with made-up orders.
What all five have is a check: they read an order, say whether they would take it, and then do
nothing with it. A paper account there uses that, for coins and for futures.

So you connect it with the same kind of key as a live account. The exchange tells you
when the key, the pair, the size or the price is wrong, or when you do not have the
money. What you do not get is a fill: no order shows up in your list and no position
opens. The balance you see is your real one, and nothing touches it.

KuCoin checks less than the others. It looks at no stop loss and no take profit on coins,
and at nothing at all for a unified account. A paper order it cannot check is refused
with a message that says so.

### Which one am I using?

You can tell the two apart at a glance. With a practice account selected, the
submit button is cream instead of green or red and says **Buy BTC on paper**, and
the line under it says "No real money moves."

A paper key goes through the same one-time **Before you trade** step as a live
one (your country and the acknowledgments), because it uses the same connect
flow and the same order path.

## 2. Bot paper mode

A [bot](/docs/bots) starts in paper mode and stays there until you explicitly
arm it. In paper mode its fills are simulated on your machine against the same
closed candles the strategy sees, using the fee and slippage you declared.

Nothing reaches the exchange. That is the point: you can leave a bot running for
a week, watch its trade log and its running profit and loss fill in, and decide
from evidence rather than from a backtest curve that already knows the answer.

Going live is a separate, deliberate gate. You type **ARM LIVE** to confirm.

## 3. Assistant paper trades

The AI's order proposals go through a [paper credential](#1-a-paper-credential)
when the confirmation card says paper, so you need one on that exchange. Without
it, a paper order is refused and nothing is sent. The card starts on paper,
unless every account you have there is live.

**Settings → Risk management** lets the assistant place practice trades without
asking, for this session, for today or always. That only ever covers paper
accounts. Live trades are a separate permission, per exchange.

## Which to use

| You want to test                       | Use                                           |
| -------------------------------------- | --------------------------------------------- |
| Whether your keys and sizing are right | A paper credential                            |
| Whether a strategy makes money         | A bot in paper mode                           |
| Whether you trust the AI's suggestions | Assistant paper trades                        |
| Whether a setup would have worked      | [Backtesting](/docs/strategies-and-backtests) |
| What a setup felt like as it happened  | [Bar replay](/docs/chart-panel#bar-replay)    |

## The one thing none of them simulate

**Your own market impact.** Practice fills assume the market absorbs your order
without noticing. If your live size is large enough to move the book, your real
fill will be worse than your practice one, and on a thin market it can be much
worse.

Slippage settings let you model this deliberately rather than discover it. And
[the order book](/docs/order-book) tells you, before you trade, whether your
size is big enough for this to matter.
