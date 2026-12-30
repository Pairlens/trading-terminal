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
import { FILES } from '../src/components/connectors/files'
import type { Network } from '@pairlens/fast-exchange-connectors'
import type { WireMessage } from '../../../packages/plugins/src/test-utils/order-wire'
import type {
  ConnectorFacts,
  Leaves,
  Line,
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

async function whatLeaves(id: string): Promise<Leaves> {
  const pretend = await import(join(PRETEND, `fake-${id}.ts`))
  const [, start] = Object.entries(pretend).find(([name]) =>
    /^fake[A-Z]/.test(name),
  ) as [string, () => Pretend]
  const account: Account | undefined =
    pretend.KALSHI_NEW_KEY ??
    Object.entries(pretend).find(([name]) => name.endsWith('_ACCOUNT'))?.[1]
  const { network, sent } = start()
  const exchange = createExchange(await FILES[id](), { network })
  const asks = !EXCHANGES.find((one) => one.id === id)?.quote
  const quote = QUOTES[id] ?? 'USDT'
  const market = asks
    ? { outcome: pretend.HOLD_ID ?? pretend.HOLD }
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
      id: 'order1',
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
  const [{ host, path, via, body, headers }] = sent
  return {
    market,
    size,
    price,
    to: `${host}${path.replace(/\/$/, '')}`,
    via,
    headers: Object.keys(headers),
    lines: [...leavesOf(body)].map(([name, value]) => lineOf(id, name, value)),
  }
}

export async function makeOrders(): Promise<ConnectorFacts['orders']> {
  const all = await Promise.all(
    EXCHANGES.map(async ({ id }) => [id, await whatLeaves(id)] as const),
  )
  return Object.fromEntries(all)
}

/** One file with the library and these exchanges, the way a server sends it. */
async function weigh(ids: ReadonlyArray<string>): Promise<number> {
  const code = [
    `export { createExchange } from '${PACKAGE}'`,
    ...ids.map((id) => `export { ${id} } from '${PACKAGE}/${id}'`),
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
  const [core, ...upTo] = await Promise.all(
    [...EXCHANGES, null].map((_, count) =>
      weigh(EXCHANGES.slice(0, count).map(({ id }) => id)),
    ),
  )
  return { core, upTo }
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
