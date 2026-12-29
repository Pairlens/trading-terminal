# Pairlens CLI

Prices, candles, order books, signals, balances and orders from your shell, on 23 exchanges. It talks to them directly, with the same connector plugins and strategy engine as the [Pairlens terminal](../../README.md), so there is no server in between and no account to make.

It is made for scripts and AI agents as much as for people. Answers are JSON on stdout, errors are JSON on stderr, and a flag it does not know is refused instead of skipped.

## Get it

You need [Bun](https://bun.sh) 1.5 or newer. The CLI is not on npm, it runs from this repository:

```bash
git clone https://github.com/Pairlens/trading-terminal
cd trading-terminal
bun install
cd apps/cli && bun link
```

That gives you a `pairlens` command in every folder. Without `bun link`, it is `bun apps/cli/src/index.ts`.

## Commands

| Command     | What it answers                                                        | Needs               |
| ----------- | ---------------------------------------------------------------------- | ------------------- |
| `markets`   | The exchanges, and what each one needs                                 | nothing             |
| `pairs`     | What an exchange lists, the busiest first                              | nothing             |
| `ticker`    | Current price and the last 24 hours, or a stream with `--watch`        | nothing             |
| `orderbook` | Bids and asks, or a stream with `--watch`                              | nothing             |
| `candles`   | Price history as JSON or CSV, up to 5,000 candles                      | nothing             |
| `signals`   | Breakout, EMA pullback and mean reversion, and the regime of the chart | nothing             |
| `balances`  | What an account holds                                                  | `setup`, an API key |
| `positions` | Open positions on futures, stocks and predictions                      | `setup`, an API key |
| `orders`    | Orders that rest, and the ones that closed lately                      | `setup`, an API key |
| `order`     | Places an order, on paper unless you say `--mode live`                 | `setup`, an API key |
| `cancel`    | Cancels an order                                                       | `setup`, an API key |
| `setup`     | Asks for your country, the acknowledgments, and limits for live orders | you, at a keyboard  |

Alpaca is the exception: it wants a key before it shows a price.

```bash
pairlens pairs --market kraken --search SOL
pairlens ticker --pair BTC-USDT
pairlens candles --pair BTC-USDT --timeframe 1d --limit 1000 --format csv > btc.csv
pairlens signals --pair SOL-USDT --timeframe 4h
pairlens order --pair BTC-USDT --side buy --size 0.001
```

`pairlens <command> --help` has every flag. The [CLI reference](https://pairlens.finance/docs/cli-reference) has the rest.

## Orders

Every order needs `pairlens setup` first, paper included. **Live orders are off** until you allow them there and set two limits in US dollars: the most for one order, and the most for all of them in 24 hours. An order above a limit, or one whose worth cannot be worked out, is not sent.

The limits stop mistakes. They do not stop a program that is allowed to run anything on your computer, because it can edit the file. Give an agent an API key without withdrawal rights, on a subaccount with only the money you are ready to lose.

Keys come from variables named after the exchange, so a key only goes to the exchange it was made at:

```bash
export KRAKEN_API_KEY=...
export KRAKEN_API_SECRET=...
pairlens balances --market kraken --mode live
```

## Give it to an agent

Any agent that can run a command can use it. Tell it that `pairlens` exists and that `pairlens help` explains it. [Agent interfaces](https://pairlens.finance/docs/agent-interfaces) says what to think about before you do.

## Working on it

```bash
bun run --cwd apps/cli typecheck
bun test apps/cli
```

The tests run the real command against pretend exchanges, so they need no network. `src/__tests__/orders-at-the-exit.test.ts` reads the order that leaves for every exchange.
