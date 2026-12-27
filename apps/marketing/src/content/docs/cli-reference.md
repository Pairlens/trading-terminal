---
title: CLI reference
searchTitle: Command line for crypto trading
description: Candles, tickers, order books, signals, and orders from the command line, using the same connectors and strategy engine as the terminal.
group: builders
order: 3
eyebrow: For builders
updated: 25 DEC 2026
readTime: 5 min read
---

The Pairlens CLI is a Bun program for headless market interaction. It uses the
exact same connector plugins and strategy engine as the terminal, so what you
see on the command line matches what you would see on the chart.

```bash
bun apps/cli/src/index.ts help
```

## Common flags

| Flag        | Meaning                                                 | Default  |
| ----------- | ------------------------------------------------------- | -------- |
| `--market`  | Which connector to use (`okx`, `binance`, `bybit`, ...) | `okx`    |
| `--pair`    | Trading pair, for example `BTC-USDT`                    | required |
| `--country` | ISO country code, for regional endpoint routing         | empty    |

`--country` matters for the same reason it matters in the terminal: several
venues serve different endpoints by region, and some refuse requests from
certain countries. Market data commands take it as given. `order` uses the
country you declared in `setup` instead, and refuses a `--country` that names
a different one.

## Commands

### candles

Historical OHLCV.

```bash
bun apps/cli/src/index.ts candles --market okx --pair BTC-USDT --timeframe 1h --limit 100
```

`--timeframe` defaults to `1h`, `--limit` to `100`, and `--format` accepts
`json` (default) or `csv`. CSV output pipes straight into anything.

```bash
bun apps/cli/src/index.ts candles --pair BTC-USDT --format csv > btc-1h.csv
```

### ticker

Current price, once or streaming.

```bash
bun apps/cli/src/index.ts ticker --market okx --pair ETH-USDT
bun apps/cli/src/index.ts ticker --market okx --pair ETH-USDT --watch
```

`--watch` holds the WebSocket open and prints each update.

### orderbook

Order book snapshot, or a live book.

```bash
bun apps/cli/src/index.ts orderbook --market binance --pair BTC-USDT --levels 20
bun apps/cli/src/index.ts orderbook --pair BTC-USDT --levels 20 --watch
```

`--levels` defaults to `10`.

### signals

Signals computed on demand from the candle buffer with
`@pairlens/strategy-engine`.

```bash
bun apps/cli/src/index.ts signals --market okx --pair SOL-USDT --timeframe 4h
```

`--timeframe` defaults to `1h` and `--lookback` to `20` candles.

### setup

Asks what the terminal asks before your first trade: the country you trade
from, then each of the eight acknowledgments, with a link to the
[Terms & Conditions](https://pairlens.finance/terms). Answer `y` to each one.
Any other answer stops it and saves nothing. There is no "prefer not to say":
an empty country switches every venue's location rules off, so trading needs a
real one.

```bash
bun apps/cli/src/index.ts setup
bun apps/cli/src/index.ts setup --country ES   # skip the country question
bun apps/cli/src/index.ts setup --status       # what is on file, as JSON
```

It reads answers line by line, so it works typed or piped. The record lives in
`~/.config/pairlens/cli.json` (or under `$XDG_CONFIG_HOME`), readable by you
only, and is never sent anywhere. `PAIRLENS_CLI_CONFIG` points it at another
file. Run `setup` again to change your country, or after the acknowledgments
change.

### order

Place an order in paper or live mode. Every order, paper included, needs
`setup` first; until then `order` exits with `setup-required` before it
contacts any venue.

```bash
bun apps/cli/src/index.ts order --market okx --pair BTC-USDT --side buy --size 0.001 --mode paper
```

| Flag      | Meaning                                                              | Default  |
| --------- | -------------------------------------------------------------------- | -------- |
| `--side`  | `buy` or `sell`                                                      | required |
| `--size`  | How many coins or shares. Contracts on futures and prediction venues | required |
| `--type`  | `market` or `limit`                                                  | `market` |
| `--price` | Limit price. Needed with `--type limit`, refused with `market`       | none     |
| `--mode`  | `paper` or `live`                                                    | `paper`  |

`--size` is never an amount of money. `--size 600` on `BTC-USDT` is 600 BTC, not
600 USDT.

`--side`, `--type`, and `--mode` take exactly the words above. Anything else,
`Paper` included, ends the command before it contacts the venue.

A paper order goes to the venue's demo account, or to its order check where it
has one. A venue with neither refuses it and sends nothing, so a paper order
never becomes a real one. See [paper trading](/docs/paper-trading) for which
venues have a demo account.

Orders need credentials, in both modes. Pass them with `--api-key`, `--api-secret`, and
`--passphrase`, or set `OKX_API_KEY`, `OKX_API_SECRET`, and `OKX_PASSPHRASE` in
the environment. The order goes straight to the venue, exactly as it does from
the terminal.

Prefer environment variables over flags in any shared shell. Flags land in your
shell history.

### markets

List the connectors available in this build, the prediction venues included.

```bash
bun apps/cli/src/index.ts markets
```

Nothing here runs in a browser, so the venues that need the desktop app in the
terminal are reachable from the CLI on any machine.

## What the CLI does not do

It is a market-interaction tool, not a headless terminal. Workflows, bots,
alerts, Python indicators, and the AI assistant all live in the terminal
process. A bot in particular needs the running app, which is
[covered in its own doc](/docs/bots).

For how the CLI compares to the other ways an agent can drive Pairlens, see
[agent interfaces](/docs/agent-interfaces).
