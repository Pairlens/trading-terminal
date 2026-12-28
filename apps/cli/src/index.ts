#!/usr/bin/env bun
// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pairlens CLI: markets and accounts from the command line, for a person, a
 * script or an AI agent.
 *
 * Every command is a row in `COMMANDS`. The same row reads its flags and
 * writes its help, so the two cannot disagree. A command answers with a value,
 * printed here as JSON, or throws, and that is printed here too.
 */
import { flagHelp, readFlags } from './args'
import { cliReadiness, readCliSetup } from './cli-config'
import { balances, cancel, orders, positions } from './commands/account'
import { MOST_CANDLES, candles, toCsv } from './commands/candles'
import { order } from './commands/order'
import { orderbook, watchOrderbook } from './commands/orderbook'
import { pairs } from './commands/pairs'
import { setup, setupStatus } from './commands/setup'
import { signals } from './commands/signals'
import { ticker, watchTicker } from './commands/ticker'
import { listenForComplaints } from './complaints'
import {
  aliasOf,
  createConnector,
  factsOf,
  getAvailableMarkets,
} from './connector'
import { readKeys } from './keys'
import { CliError, print, printError } from './output'
import type { FlagSpecs, Flags } from './args'
import type { Mode } from './account'

type Command = {
  does: string
  flags: FlagSpecs
  /** Said under the flags, one line each. */
  notes?: Array<string>
  examples: Array<string>
  /** What it answers is printed. Undefined: it has said everything itself. */
  run: (flags: Flags) => unknown
}

const MARKET = {
  market: {
    help: 'Exchange to ask. `markets` lists them',
    value: 'id',
    default: 'okx',
  },
} satisfies FlagSpecs

const PAIR = {
  pair: { help: 'What to look at, e.g. BTC-USDT', value: 'pair' },
} satisfies FlagSpecs

const NEEDED_PAIR = {
  pair: { ...PAIR.pair, required: true },
} satisfies FlagSpecs

const COUNTRY = {
  country: {
    help: 'ISO country code. Picks the regional host. Left out, the country from `setup`',
    value: 'code',
  },
} satisfies FlagSpecs

const KEYS = {
  'api-key': { help: 'Better in the environment, see below', value: 'key' },
  'api-secret': { help: 'The same', value: 'secret' },
  passphrase: { help: 'OKX, KuCoin and Bitget', value: 'text' },
} satisfies FlagSpecs

const MODE = {
  mode: {
    help: 'paper or live',
    value: 'mode',
    words: ['paper', 'live'],
    default: 'paper',
  },
} satisfies FlagSpecs

const TIMEFRAME = {
  timeframe: {
    help: 'Candle length: 1m, 5m, 15m, 30m, 1h, 2h, 4h, 1d, 1w',
    value: 'length',
    default: '1h',
  },
} satisfies FlagSpecs

const WATCH = {
  watch: { help: 'Go on until Ctrl+C. Piped, it writes one JSON a line' },
} satisfies FlagSpecs

const KEY_NOTES = [
  "Keys come from variables named after the exchange, such as KRAKEN_API_KEY and KRAKEN_API_SECRET. `markets` lists each exchange's.",
]

const keysFrom = (flags: Flags) => ({
  apiKey: flags.maybe('api-key'),
  apiSecret: flags.maybe('api-secret'),
  passphrase: flags.maybe('passphrase'),
})

const accountFrom = (flags: Flags) => ({
  market: flags.text('market'),
  mode: flags.text('mode') as Mode,
  country: flags.maybe('country'),
  keys: keysFrom(flags),
})

/** A connector for reading prices. Alpaca wants an account for that too. */
async function reader(flags: Flags) {
  const facts = factsOf(flags.text('market'))
  const country =
    flags.maybe('country')?.toUpperCase() ??
    cliReadiness(readCliSetup()).country ??
    ''
  const account = facts.dataNeedsKeys
    ? { ...readKeys(facts.market, aliasOf(facts.market), {}), mode: 'paper' }
    : {}
  return {
    facts,
    manager: await createConnector(facts.market, country, account),
  }
}

const COMMANDS: Record<string, Command> = {
  markets: {
    does: 'Exchanges it can talk to, and what each one needs',
    flags: {},
    examples: ['markets'],
    run: () => getAvailableMarkets().map(factsOf),
  },
  pairs: {
    does: 'Pairs an exchange lists, the busiest first',
    flags: {
      ...MARKET,
      search: { help: 'Only what has this in its name', value: 'text' },
      limit: {
        help: 'How many',
        value: 'n',
        default: '50',
        number: { min: 1, whole: true },
      },
      ...COUNTRY,
    },
    examples: ['pairs --market kraken --search SOL'],
    run: async (flags) => {
      const { facts, manager } = await reader(flags)
      return pairs(manager, facts, {
        search: flags.maybe('search'),
        limit: flags.number('limit'),
      })
    },
  },
  ticker: {
    does: 'Current price and the last 24 hours',
    flags: { ...MARKET, ...NEEDED_PAIR, ...WATCH, ...COUNTRY },
    notes: ['A field the exchange does not send is null.'],
    examples: ['ticker --pair BTC-USDT', 'ticker --pair ETH-USDT --watch'],
    run: async (flags) => {
      const { facts, manager } = await reader(flags)
      const where = { market: facts.market, pair: flags.text('pair') }
      return flags.on('watch')
        ? watchTicker(manager, where)
        : ticker(manager, where)
    },
  },
  orderbook: {
    does: 'Bids and asks, best price first',
    flags: {
      ...MARKET,
      ...NEEDED_PAIR,
      levels: {
        help: 'How many prices on each side',
        value: 'n',
        default: '10',
        number: { min: 1, max: 1000, whole: true },
      },
      ...WATCH,
      ...COUNTRY,
    },
    examples: ['orderbook --market kraken --pair BTC-USD --levels 20'],
    run: async (flags) => {
      const { facts, manager } = await reader(flags)
      const ask = {
        market: facts.market,
        pair: flags.text('pair'),
        levels: flags.number('levels'),
      }
      return flags.on('watch')
        ? watchOrderbook(manager, ask)
        : orderbook(manager, ask)
    },
  },
  candles: {
    does: 'Price history, oldest first',
    flags: {
      ...MARKET,
      ...NEEDED_PAIR,
      ...TIMEFRAME,
      limit: {
        help: `How many, up to ${MOST_CANDLES}`,
        value: 'n',
        default: '100',
        number: { min: 1, max: MOST_CANDLES, whole: true },
      },
      format: {
        help: 'json or csv',
        value: 'format',
        words: ['json', 'csv'],
        default: 'json',
      },
      ...COUNTRY,
    },
    examples: [
      'candles --pair BTC-USDT --timeframe 4h --limit 500',
      'candles --pair BTC-USDT --format csv > btc.csv',
    ],
    run: async (flags) => {
      const { facts, manager } = await reader(flags)
      const rows = await candles(manager, {
        market: facts.market,
        pair: flags.text('pair'),
        timeframe: flags.text('timeframe'),
        limit: flags.number('limit'),
      })
      if (flags.text('format') === 'json') return rows
      console.log(toCsv(rows))
      return undefined
    },
  },
  signals: {
    does: 'What the strategies in the terminal say about a chart',
    flags: {
      ...MARKET,
      ...NEEDED_PAIR,
      ...TIMEFRAME,
      lookback: {
        help: 'How many candles back `recentSignal` may be',
        value: 'n',
        default: '20',
        number: { min: 1, max: 300, whole: true },
      },
      ...COUNTRY,
    },
    examples: ['signals --pair SOL-USDT --timeframe 4h'],
    run: async (flags) => {
      const { facts, manager } = await reader(flags)
      return signals(manager, {
        market: facts.market,
        pair: flags.text('pair'),
        timeframe: flags.text('timeframe'),
        lookback: flags.number('lookback'),
      })
    },
  },
  balances: {
    does: 'What an account holds',
    flags: { ...MARKET, ...MODE, ...COUNTRY, ...KEYS },
    notes: KEY_NOTES,
    examples: ['balances --market kraken --mode live'],
    run: (flags) => balances(accountFrom(flags)),
  },
  positions: {
    does: 'Open positions, on futures, stocks and predictions',
    flags: { ...MARKET, ...MODE, ...COUNTRY, ...KEYS },
    notes: KEY_NOTES,
    examples: ['positions --market okx-futures'],
    run: (flags) => positions(accountFrom(flags)),
  },
  orders: {
    does: 'Orders that rest, and the ones that closed lately',
    flags: { ...MARKET, ...PAIR, ...MODE, ...COUNTRY, ...KEYS },
    notes: [
      'Some exchanges only give the history of one pair: name it with --pair.',
      ...KEY_NOTES,
    ],
    examples: ['orders --market okx --pair BTC-USDT'],
    run: (flags) =>
      orders({ ...accountFrom(flags), pair: flags.maybe('pair') }),
  },
  order: {
    does: 'Place an order. Needs `setup`, and live orders need it to allow them',
    flags: {
      ...MARKET,
      ...NEEDED_PAIR,
      side: {
        help: 'buy or sell',
        value: 'side',
        words: ['buy', 'sell'],
        required: true,
      },
      size: {
        help: 'Coins or shares. Contracts on futures and predictions. Never money',
        value: 'n',
        required: true,
        number: {},
      },
      type: {
        help: 'market or limit',
        value: 'type',
        words: ['market', 'limit'],
        default: 'market',
      },
      price: { help: 'For a limit order', value: 'n', number: {} },
      'reduce-only': {
        help: 'Futures: close, and never open',
      },
      ...MODE,
      ...COUNTRY,
      ...KEYS,
    },
    notes: [
      'A paper order goes to the demo account of the exchange. One without a demo account refuses it.',
      ...KEY_NOTES,
    ],
    examples: [
      'order --pair BTC-USDT --side buy --size 0.001',
      'order --pair BTC-USDT --side sell --size 0.001 --type limit --price 120000 --mode live',
    ],
    run: (flags) => {
      const limit = flags.text('type') === 'limit'
      if (limit !== (flags.maybe('price') !== undefined)) {
        throw new CliError(
          'usage',
          limit
            ? 'A limit order needs a --price.'
            : 'A market order takes no --price. Leave it out, or add --type limit.',
        )
      }
      return order({
        ...accountFrom(flags),
        pair: flags.text('pair'),
        side: flags.text('side') as 'buy' | 'sell',
        type: flags.text('type') as 'market' | 'limit',
        size: flags.text('size'),
        price: flags.maybe('price'),
        reduceOnly: flags.on('reduce-only'),
      })
    },
  },
  cancel: {
    does: 'Cancel an order that rests',
    flags: {
      ...MARKET,
      ...NEEDED_PAIR,
      'order-id': {
        help: 'From `order` or `orders`',
        value: 'id',
        required: true,
      },
      trigger: {
        help: 'It is a stop loss or take profit: `triggerOrder` in `orders`',
      },
      ...MODE,
      ...COUNTRY,
      ...KEYS,
    },
    notes: KEY_NOTES,
    examples: ['cancel --market okx --pair BTC-USDT --order-id 1234567890'],
    run: (flags) =>
      cancel({
        ...accountFrom(flags),
        pair: flags.text('pair'),
        orderId: flags.text('order-id'),
        trigger: flags.on('trigger'),
      }),
  },
  setup: {
    does: 'Your country, the acknowledgments, and whether live orders are allowed',
    flags: {
      country: { help: 'Skip the country question', value: 'code' },
      live: { help: 'Only the question about live orders and their limits' },
      status: { help: 'Print what is on file, and ask nothing' },
    },
    notes: ['It wants a person at a keyboard, so it takes no piped answers.'],
    examples: ['setup', 'setup --live', 'setup --status'],
    run: async (flags) => {
      if (flags.on('status')) return setupStatus()
      process.exitCode = await setup({
        country: flags.maybe('country'),
        live: flags.on('live'),
      })
      return undefined
    },
  },
}

const RUN = 'pairlens'

function overview(): string {
  const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length))
  return `Pairlens CLI: markets and accounts from the command line.

Usage: ${RUN} <command> [flags]

${Object.entries(COMMANDS)
  .map(([name, { does }]) => `  ${name.padEnd(width)}  ${does}`)
  .join('\n')}

Answers are JSON on stdout. Errors are JSON on stderr, with exit code 1 and a
status: usage, error, setup-required, live-off, over-limit, rejected or unknown.
Unknown means that an order went out and no answer came back.

Flags of one command: ${RUN} <command> --help
Without \`bun link\`, ${RUN} is \`bun apps/cli/src/index.ts\` in the repository.`
}

function helpFor(name: string, command: Command): string {
  const parts = [`${name}: ${command.does}`]
  if (Object.keys(command.flags).length > 0) parts.push(flagHelp(command.flags))
  if (command.notes) parts.push(command.notes.join('\n'))
  parts.push(command.examples.map((line) => `  ${RUN} ${line}`).join('\n'))
  return parts.join('\n\n')
}

const HELP = new Set(['help', '--help', '-h'])

async function main([name = 'help', ...rest]: Array<string>): Promise<void> {
  if (HELP.has(name)) {
    const [about = ''] = rest
    console.log(
      Object.hasOwn(COMMANDS, about)
        ? helpFor(about, COMMANDS[about])
        : overview(),
    )
    return
  }
  if (!Object.hasOwn(COMMANDS, name)) {
    throw new CliError(
      'usage',
      `Unknown command: ${name}. There is ${Object.keys(COMMANDS).join(', ')}.`,
    )
  }
  const command = COMMANDS[name]
  if (rest.some((word) => word === '--help' || word === '-h')) {
    console.log(helpFor(name, command))
    return
  }
  const answer = await command.run(readFlags(name, command.flags, rest))
  if (answer !== undefined) print(answer)
}

listenForComplaints()
main(process.argv.slice(2))
  .catch((error: unknown) => {
    printError(error)
    process.exitCode = 1
  })
  // Sockets and timers of a connector would keep the process alive.
  .finally(() => process.exit())
