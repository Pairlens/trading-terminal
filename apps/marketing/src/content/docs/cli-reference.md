---
title: CLI reference
searchTitle: Command line for crypto trading
description: Prices, candles, order books, signals, balances and orders from the command line, as JSON, on 23 exchanges. Live orders are off until you allow them.
group: builders
order: 3
eyebrow: For builders
updated: 30 DEC 2026
readTime: 9 min read
---

The Pairlens CLI talks to exchanges from your shell. It uses the same connector
plugins and strategy engine as the terminal, so what you see on the command line
matches what you would see on the chart. It is made for scripts and AI agents as
much as for people: answers are JSON, and a wrong flag is refused instead of
skipped. [See it run](/headless), recorded in a real shell.

If your agent should see the terminal on your screen and ask you before it trades,
connect it to the [desktop app](/docs/use-pairlens-from-your-agent) instead.

## Get it

The CLI runs from the repository, with [Bun](https://bun.sh) 1.5 or newer.
It is not on npm.

```bash
git clone https://github.com/Pairlens/trading-terminal
cd trading-terminal
bun install
cd apps/cli && bun link
```

`bun link` gives you a `pairlens` command that works in any folder. Without it,
`pairlens` in the examples below is `bun apps/cli/src/index.ts` from the root of
the repository.

```bash
pairlens                  # every command
pairlens candles --help   # the flags of one
```

## What comes back

The answer goes to stdout as JSON: on one line when it is piped, spread out when
you look at it. `candles` can also write CSV.

Errors go to stderr as JSON, with exit code 1:

```json
{
  "status": "usage",
  "error": "Unknown flag --limt. candles takes --market, ..."
}
```

| `status`         | Meaning                                                                         |
| ---------------- | ------------------------------------------------------------------------------- |
| `usage`          | The command is wrong: a flag, a number, a market                                |
| `error`          | It could not be answered. No order was sent                                     |
| `setup-required` | Run `pairlens setup` first                                                      |
| `live-off`       | Live orders are not allowed on this machine                                     |
| `closed-here`    | The exchange may not be used in your country. Nothing was sent                  |
| `over-limit`     | The order is above a limit you set. Nothing was sent                            |
| `rejected`       | The exchange, or the check in front of it, said no                              |
| `unknown`        | An order went out and no answer came back. Look at `orders` before you retry it |

A `note` on stderr is not an error. It comes with an answer, for example when an
exchange had fewer candles than you asked for.

## Common flags

| Flag        | Meaning                                           | Default                   |
| ----------- | ------------------------------------------------- | ------------------------- |
| `--market`  | The exchange. `pairlens markets` lists all 23     | `okx`                     |
| `--pair`    | What to look at, for example `BTC-USDT`           | required on most commands |
| `--country` | ISO country code, for exchanges that go by region | the one from `setup`      |

Futures pairs have three parts, `BTC-USDT-USDT`: the coin, the money it is
priced in, and the money it settles in.

`--country` matters for the same reason it matters in the terminal: several
exchanges have a different address per region, and some are
[closed in certain countries](/docs/connect-an-exchange#closed-where-you-live). There
`order` still sells and closes, and refuses to buy or open.
The account commands use the country you declared in `setup`, and refuse a
`--country` that names a different one.

## Reading markets

These need no account, except on Alpaca, which asks for a key before it shows a
price.

### markets

Every exchange with its id, what kind of market it is, whether it takes paper
orders, and the names of the variables your key goes into.

```bash
pairlens markets
```

Nothing here runs in a browser, so the exchanges that need the desktop app in the
terminal work from the CLI on any machine.

### pairs

What an exchange lists, the busiest first. On futures it says how many coins are
in one contract. Kalshi and Polymarket list thousands of questions, so they need
`--search`.

```bash
pairlens pairs --market kraken --search SOL
pairlens pairs --market kalshi --search bitcoin
```

`--limit` defaults to `50`. Bitvavo has no such list.

### ticker

The current price and the last 24 hours, once or streaming.

```bash
pairlens ticker --pair ETH-USDT
pairlens ticker --pair ETH-USDT --watch
```

A field the exchange does not send is `null`. It is never a zero that looks like
a price. With `--watch` you get a line that updates in place, or one JSON object
per line when you pipe it.

Without `--watch`, the command always ends. If no price comes within 20 seconds
it exits with an error that says why.

### orderbook

Bids and asks, best price first, as `[price, size]`.

```bash
pairlens orderbook --market kraken --pair BTC-USD --levels 20
pairlens orderbook --pair BTC-USDT --watch
```

`--levels` defaults to `10`.

### candles

Price history, oldest first. The newest candle may still be forming.

```bash
pairlens candles --pair BTC-USDT --timeframe 4h --limit 1000
pairlens candles --pair BTC-USDT --format csv > btc-1h.csv
```

`--timeframe` defaults to `1h` and `--limit` to `100`, up to `5000`. An exchange
hands out a few hundred candles at a time, and the CLI asks for page after page
until it has them all. Some exchanges keep only so many: Kraken has 720 per
timeframe. Then you get what there is and a note with the count.

### signals

What the terminal's own strategies say about a chart, worked out on your machine
from the last 300 candles with `@pairlens/strategy-engine`.

```bash
pairlens signals --pair SOL-USDT --timeframe 4h
```

`signal` is the one on the newest candle and `recentSignal` the newest one within
the last `--lookback` candles (`20` by default). Both are `null` when there is
none.

## Before the first order: setup

`setup` asks what the terminal asks before your first trade: the country you
trade from, then each of the eight acknowledgments, with a link to the
[Terms & Conditions](https://pairlens.finance/terms). There is no "prefer not to
say": an empty country switches every exchange's location rules off, so trading
needs a real one.

Then it asks one more thing: whether live orders may leave this machine, and up
to how much.

```bash
pairlens setup
pairlens setup --live       # only the question about live orders
pairlens setup --status     # what is on file
```

It takes answers from a keyboard and not from a pipe, because the
acknowledgments are your word and not your script's. The record lives in
`~/.config/pairlens/cli.json` (or under `$XDG_CONFIG_HOME`), readable by you
only, and is never sent anywhere. `PAIRLENS_CLI_CONFIG` points it at another
file.

## Live orders are off until you allow them

Paper orders work as soon as `setup` is done. A live order is refused with
`live-off` until you say yes in `setup` and give two amounts in US dollars:

- **The most for one live order.** It catches the wrong unit: `--size 500` on
  `BTC-USDT` is 500 BTC, not 500 USDT.
- **The most for all live orders in 24 hours.** It catches a loop that sends the
  same small order again and again.

Before a live order goes out, the CLI looks up the price and works out what the
order is worth. Over a limit, nothing is sent. If the worth cannot be worked out,
nothing is sent either. An order the exchange refuses does not count towards the
24 hours. One without an answer does.

There is no flag that lifts the limits. An order that only closes a futures
position (`--reduce-only`) is not held back by its size.

**These limits are a guard rail, not a lock.** They stop mistakes, your own and
an agent's. They do not stop a program that is allowed to run anything on your
computer, because it can edit the file. The real boundary is the API key: make
one without withdrawal rights, on a subaccount with only the money you are ready
to lose.

The [risk guardrails](/docs/risk-guardrails) of the terminal are a different
thing. They live in the running terminal and do not reach the CLI.

## Your account

### Keys

Each exchange reads its own variables, so a key only ever goes to the exchange it
was made at:

```bash
export KRAKEN_API_KEY=...
export KRAKEN_API_SECRET=...
pairlens balances --market kraken --mode live
```

OKX, KuCoin and Bitget also need a passphrase, such as `OKX_PASSPHRASE`. Futures
use the key of the spot exchange where one key opens both, so `KRAKEN_API_KEY` is for
Kraken Futures too. `pairlens markets`
lists the exact names. For Hyperliquid they are `HYPERLIQUID_ADDRESS`, the address of
your account, and `HYPERLIQUID_API_WALLET_KEY`, the private key of an
[API wallet](/docs/cex-futures#hyperliquid). An OKX account opened in another region than your country
needs `OKX_ENTITY` set to `global`, `eea` or `us`.

`--api-key`, `--api-secret` and `--passphrase` work too. Prefer the variables:
flags end up in your shell history. The CLI never reads the keychain or the vault
of the terminal.

Every account command takes `--mode paper` (the default) or `--mode live`. Many
exchanges give out separate keys for their demo account.

### balances, positions, orders

```bash
pairlens balances --market okx
pairlens positions --market okx-futures
pairlens orders --market okx --pair BTC-USDT
```

`orders` answers with `open` and `history`. Some exchanges only give the history
of one pair at a time, so name it with `--pair`.

### order

```bash
pairlens order --pair BTC-USDT --side buy --size 0.001
```

| Flag            | Meaning                                                               | Default  |
| --------------- | --------------------------------------------------------------------- | -------- |
| `--side`        | `buy` or `sell`                                                       | required |
| `--size`        | How many coins or shares. Contracts on futures and prediction markets | required |
| `--type`        | `market` or `limit`                                                   | `market` |
| `--price`       | Limit price. Needed with `--type limit`, refused with `market`        | none     |
| `--reduce-only` | Futures: close a position, and never open one                         | off      |
| `--mode`        | `paper` or `live`                                                     | `paper`  |

`--size` is never an amount of money.

A paper order goes to the exchange's demo account, or to its order check where it
has one. An exchange with neither refuses it and sends nothing, so a paper order
never becomes a real one. After an order check the answer says `"status": "checked"`:
the exchange would take the order, and none was placed. `pairlens markets` says which ones take paper orders,
and [paper trading](/docs/paper-trading) explains how they differ.

A live order that was accepted says what it counted as:

```json
{
  "status": "accepted",
  "market": "kraken",
  "mode": "live",
  "orderId": "O...",
  "worthUsd": 49.2
}
```

Polymarket orders are signed by a wallet, and the CLI has none.

### cancel

```bash
pairlens cancel --market okx --pair BTC-USDT --order-id 1234567890
```

The id comes from `order` or `orders`. For a stop loss or a take profit, where
`orders` says `triggerOrder`, add `--trigger`. Cancelling on a live account needs
live orders to be allowed, because the order you cancel may be your stop loss.

## What the CLI does not do

It is a tool for markets and orders, not a headless terminal. Workflows, bots,
alerts, Python indicators and the AI assistant all live in the terminal. A bot in
particular needs the running app, which is [covered in its own doc](/docs/bots).

For how the CLI compares to the other ways an agent can work with Pairlens, see
[agent interfaces](/docs/agent-interfaces).
