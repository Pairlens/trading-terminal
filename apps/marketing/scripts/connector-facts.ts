// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /connectors says about the exchange library that nobody may type by hand:
// what leaves for each exchange when somebody places one order, and how much
// each exchange adds to a page. Both are made with the package itself, a
// made-up key and the pretend exchanges that our connectors are tested on.
//
//   bun run connectors          writes src/components/connectors/facts.json
//
// `src/components/connectors/__tests__/facts.test.ts` makes it again and fails
// when the file is behind the package.
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { createExchange } from '@pairlens/fast-exchange-connectors'
import { EXCHANGES, PACKAGE } from '../src/components/connectors/exchanges'
import type { ExchangeFile, Network } from '@pairlens/fast-exchange-connectors'
import type { WireMessage } from '../../../packages/plugins/src/test-utils/order-wire'
import type {
  ConnectorFacts,
  Leaves,
  Line,
  MarkLine,
  Of,
} from '../src/components/connectors/facts'

const PRETEND = join(
  import.meta.dir,
  '../../../packages/plugins/src/test-utils',
)
export const FACTS = join(
  import.meta.dir,
  '../src/components/connectors/facts.json',
)

/** The market each pretend exchange has, where it is not BTC for USDT. */
const QUOTES: Record<string, string> = {
  bitvavo: 'EUR',
  coinbase: 'USD',
  cryptocom: 'USD',
  hyperliquid: 'USDC',
}

/** A field that carries a word of the order, under the name it has there. */
const YOURS: Record<string, Of> = {
  ...named(
    'market',
    'instId symbol pair product_id currency_pair instrument_name market a ticker tokenId',
  ),
  ...named('side', 'side b'),
  ...named('type', 'ordType type ordertype orderType ord_type'),
  ...named(
    'size',
    'sz quantity qty volume size base_size amount s count takerAmount',
  ),
  ...named('price', 'px price limit_price p makerAmount'),
  ...named(
    'id',
    'clOrdId newClientOrderId orderLinkId cl_ord_id clientOid client_order_id text client-order-id client_oid cid identifier clientOrderId c',
  ),
}

function named(of: Of, names: string): Record<string, Of> {
  return Object.fromEntries(names.split(' ').map((name) => [name, of]))
}

const WAITS = 'It waits until it fills'
const NO_LOAN = 'Paid in full, nothing borrowed'
const COUNTER = 'Which message this is'
/** A field that you did not write, and why the exchange wants it. */
const ASKED: Record<string, string> = {
  tdMode: NO_LOAN,
  spot_margin: NO_LOAN,
  category: 'Coins, not futures',
  timeInForce: WAITS,
  time_in_force: WAITS,
  force: WAITS,
  tif: WAITS,
  newOrderRespType: 'How much it answers',
  recvWindow: 'Too old after 5 seconds',
  timestamp: 'When it was signed',
  nonce: 'A number used once',
  salt: 'A number used once',
  signature: 'Signed with your key',
  post_only: 'It may fill right away',
  'account-id': 'Your account there',
  source: 'It comes from a program',
  operatorId: 'It wants a number here, always 1',
  self_trade_prevention_type: 'It never trades with yourself',
  requestId: COUNTER,
  id: COUNTER,
  method: 'What to do',
  action: 'What to do',
  r: 'It may open a position',
  grouping: 'One order on its own',
  maker: 'Your account there',
  signer: 'Your account there',
  signatureType: 'What kind of wallet signs',
  expiration: 'It never runs out',
  metadata: 'Empty',
  builder: 'Whose code it carries: nobody’s',
  deferExec: 'It is matched right away',
  owner: 'Your key there',
}

/** Where a name means something else than it does everywhere else. */
const HERE: Record<string, Record<string, Partial<Line>>> = {
  kraken: { type: { of: 'side' } },
  htx: { type: { of: 'side', also: 'type' } },
  bitfinex: {
    amount: { of: 'size', why: 'Above zero it buys, below it sells' },
  },
  hyperliquid: {
    type: { of: undefined, why: 'What to do' },
    a: { why: 'Its number for BTC' },
  },
  polymarket: {
    makerAmount: { why: 'Price times size, in millionths of a dollar' },
    takerAmount: { why: 'In millionths of a contract' },
    orderType: { of: 'type', why: 'A limit that waits until it fills' },
  },
}

const CODE = 'YOURCODE'
/** What somebody with a deal would set, where it is more than a code. */
const BROKERS: Record<string, Record<string, string>> = {
  hyperliquid: { address: `0x${'ab'.repeat(20)}`, feeBps: '2.5' },
  kucoin: { partner: CODE, name: 'YOURNAME', key: 'your-partner-key' },
  polymarket: { code: `0x${'cd'.repeat(32)}` },
}
/** Fields of a mark that do not speak for themselves. */
const MARKS: Record<string, string> = {
  'builder.f': 'Your fee, in tenths of a basis point',
  'kc-api-partner-sign': 'Signed with your partner key',
  'kc-api-partner-verify': 'It should check that',
}

/** Different every time, so it is not written down. */
const EACH_TIME = /^(timestamp|nonce|salt|signature)$/

/** Every field of a message with a value of its own, however deep it lies. */
function* leavesOf(value: object): Generator<[string, unknown]> {
  for (const [name, inner] of Object.entries(value)) {
    if (name === 'signature') yield [name, '']
    else if (Array.isArray(inner)) for (const one of inner) yield* leavesOf(one)
    else if (inner !== null && typeof inner === 'object') {
      const [only, ...more] = Object.keys(inner)
      // The kind of order is the name of what is inside.
      if (!more.length && /limit/.test(only)) yield [name, only]
      yield* leavesOf(inner)
    } else yield [name, inner]
  }
}

function lineOf(exchange: string, name: string, value: unknown): Line {
  const here = HERE[exchange]?.[name]
  const of =
    here && 'of' in here
      ? here.of
      : (YOURS[name] ??
        // Coinbase and Hyperliquid name the kind of order as a thing.
        (/^(t|order_configuration)$/.test(name) ? 'type' : undefined))
  const why = here?.why ?? (of ? undefined : ASKED[name])
  if (!of && !why) throw new Error(`${exchange} is sent '${name}', and why?`)
  return {
    name,
    value: EACH_TIME.test(name) ? '…' : String(value),
    ...(of && { of }),
    ...(here?.also && { also: here.also }),
    ...(why && { why }),
  }
}

interface Pretend {
  network: Network
  sent: Array<WireMessage>
}
type Account = { apiKey: string; apiSecret: string; passphrase?: string }

/** With accounts and orders, which the page itself does without. */
export const fileOf = async (id: string): Promise<ExchangeFile> =>
  (await import(`${PACKAGE}/${id}`))[id]

/** A made-up order, sent to the pretend exchange through the real library. */
async function send(id: string, broker?: Record<string, string>) {
  const pretend = await import(join(PRETEND, `fake-${id}.ts`))
  const [, start] = Object.entries(pretend).find(([name]) =>
    /^fake[A-Z]/.test(name),
  ) as [string, () => Pretend]
  const account: Account | undefined =
    pretend.KALSHI_NEW_KEY ??
    Object.entries(pretend).find(([name]) => name.endsWith('_ACCOUNT'))?.[1]
  const { network, sent } = start()
  const exchange = createExchange(await fileOf(id), { network, broker })
  const asks = !EXCHANGES.find((one) => one.id === id)?.quote
  const quote = QUOTES[id] ?? 'USDT'
  const market = asks
    ? { outcome: String(pretend.HOLD_ID ?? pretend.HOLD) }
    : { base: 'BTC', quote, ...(id === 'hyperliquid' && { settle: 'USDC' }) }
  const size = asks ? '10' : '0.01'
  const price = asks ? '0.4' : '48000'
  const key: Record<string, string> =
    id === 'polymarket'
      ? { privateKey: pretend.WALLET_KEY }
      : id === 'hyperliquid'
        ? { address: account!.apiKey, privateKey: account!.apiSecret }
        : {
            apiKey: account!.apiKey,
            secret: account!.apiSecret,
            ...(account!.passphrase && { passphrase: account!.passphrase }),
          }
  try {
    await exchange.connect({ key }).placeOrder({
      clientOrderId: 'order1',
      mode: 'live',
      market,
      side: 'buy',
      type: 'limit',
      price,
      size: { coins: size },
    })
  } finally {
    exchange.close()
  }
  if (sent.length !== 1) throw new Error(`${id} was sent ${sent.length} things`)
  return { market, size, price, message: sent[0] }
}

/** Every value of a message by its whole name, like `meta.aff_code`. */
function flat(value: unknown, at = ''): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return { [at]: value }
  return Object.assign(
    {},
    ...Object.entries(value).map(([name, inner]) =>
      flat(inner, at ? `${at}.${name}` : name),
    ),
  )
}

/** What a code of one's own adds to the message, and nothing else may change. */
function markOf(plain: WireMessage, marked: WireMessage): Array<MarkLine> {
  const lines: Array<MarkLine> = []
  const add = (name: string, value: string, where: MarkLine['in']) => {
    const joins = value !== CODE && value.endsWith('order1') ? 'id' : undefined
    lines.push({
      name,
      in: where,
      value: name.endsWith('-sign') ? '…' : value.replace(/order1$/, ''),
      ...(joins && { joins }),
      ...(MARKS[name] && { why: MARKS[name] }),
    })
  }
  for (const [name, value] of Object.entries(marked.headers))
    if (!(name in plain.headers)) add(name, value, 'headers')
  const before = flat(plain.body)
  for (const [path, value] of Object.entries(flat(marked.body))) {
    const names = path.split('.')
    if (before[path] === value || names.some((name) => EACH_TIME.test(name)))
      continue
    add(path.replace(/^(action|params|order)\./, ''), String(value), 'message')
  }
  return lines
}

async function whatLeaves(id: string): Promise<Leaves> {
  const { market, size, price, message } = await send(id)
  const { host, path, via, body, headers } = message
  const write = (await fileOf(id)).account?.broker && {
    ...(BROKERS[id] ?? { code: CODE }),
  }
  return {
    market,
    size,
    price,
    to: `${host}${path.replace(/\/$/, '')}`,
    via,
    headers: Object.keys(headers),
    lines: [...leavesOf(body)].map(([name, value]) => lineOf(id, name, value)),
    ...(write && {
      broker: {
        write,
        lines: markOf(message, (await send(id, write)).message),
      },
    }),
  }
}

export async function makeOrders(): Promise<ConnectorFacts['orders']> {
  const all = await Promise.all(
    EXCHANGES.map(async ({ id }) => [id, await whatLeaves(id)] as const),
  )
  return Object.fromEntries(all)
}

/** One file with the library and these exchanges, the way a server sends it. */
async function weigh(
  ids: ReadonlyArray<string>,
  ending: '' | 'Prices',
): Promise<number> {
  const code = [
    `export { createExchange } from '${PACKAGE}'`,
    ...ids.map((id) => `export { ${id}${ending} } from '${PACKAGE}/${id}'`),
  ].join('\n')
  // It is on no disk, and the package is found from where it would be.
  const entry = join(import.meta.dir, 'entry.ts')
  const { outputs } = await Bun.build({
    entrypoints: [entry],
    files: { [entry]: code },
    minify: true,
    target: 'browser',
  })
  return brotliCompressSync(await outputs[0].arrayBuffer()).length
}

export async function makeSizes(): Promise<ConnectorFacts['sizes']> {
  const upTo = (ending: '' | 'Prices') =>
    Promise.all(
      EXCHANGES.map((_, index) =>
        weigh(
          EXCHANGES.slice(0, index + 1).map(({ id }) => id),
          ending,
        ),
      ),
    )
  const [prices, orders] = await Promise.all([upTo('Prices'), upTo('')])
  return { prices, orders }
}

export async function makeFacts(): Promise<ConnectorFacts> {
  const { version } = await Bun.file(
    join(import.meta.dir, `../node_modules/${PACKAGE}/package.json`),
  ).json()
  return { version, sizes: await makeSizes(), orders: await makeOrders() }
}

if (import.meta.main) {
  const facts = await makeFacts()
  await Bun.write(FACTS, `${JSON.stringify(facts, null, 2)}\n`)
  console.log(`Written from ${PACKAGE} ${facts.version}`)
  process.exit(0)
}
