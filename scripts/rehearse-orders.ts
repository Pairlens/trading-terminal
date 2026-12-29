// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every kind of order once, with a key of a demo account.
 *
 *   bun run rehearse okx --country ES
 *
 * An exchange moves to our own library after this has gone through. The key is
 * read from the variables the command line uses (OKX_API_KEY, OKX_API_SECRET,
 * OKX_PASSPHRASE), from the shell or from `.env.local`. It has to be a key of
 * the exchange's test network: the orders are marked as paper, so an exchange
 * refuses them with any other. What is done is in `rehearsal.ts`.
 *
 * Not every account may trade every pair. `--pair` and `--futures-pair` take
 * others, and `--only spot` leaves the futures out.
 */
import { parseArgs } from 'node:util'
import { readKeys } from '../apps/cli/src/keys'
import {
  createHyperliquidMarketConnectorPlugin,
  hyperliquidMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/hyperliquid'
import {
  createOkxFuturesMarketConnectorPlugin,
  createOkxMarketConnectorPlugin,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/okx'
import {
  REHEARSAL_ACCOUNT,
  rehearse,
} from '../packages/plugins/src/__tests__/live/rehearsal'
import type { Step } from '../packages/plugins/src/__tests__/live/rehearsal'

const EXCHANGES = {
  hyperliquid: [
    {
      market: 'hyperliquid',
      kind: 'perp',
      pair: 'BTC-USDC-USDC',
      create: () =>
        createHyperliquidMarketConnectorPlugin(
          hyperliquidMarketConnectorManifest,
        ),
      // One contract is one coin there.
      contracts: '0.001',
    },
  ],
  okx: [
    {
      market: 'okx',
      kind: 'spot',
      pair: 'BTC-USDT',
      create: () => createOkxMarketConnectorPlugin(okxMarketConnectorManifest),
      brackets: true,
      exitsOnOrder: true,
    },
    {
      market: 'okx-futures',
      kind: 'perp',
      pair: 'BTC-USDT-USDT',
      create: () =>
        createOkxFuturesMarketConnectorPlugin(
          okxFuturesMarketConnectorManifest,
        ),
      // A hundredth of a bitcoin.
      contracts: '1',
    },
  ],
} as const

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    country: { type: 'string' },
    pair: { type: 'string' },
    'futures-pair': { type: 'string' },
    only: { type: 'string' },
  },
})
const [exchange = ''] = positionals
const country = values.country?.toUpperCase()

if (!(exchange in EXCHANGES) || !country) {
  console.error(
    `bun run rehearse <${Object.keys(EXCHANGES).join('|')}> --country ES\n` +
      '  --pair, --futures-pair   other markets than BTC-USDT\n' +
      '  --only spot|perp         one half',
  )
  process.exit(2)
}

const all: Array<Step> = []
for (const part of EXCHANGES[exchange as keyof typeof EXCHANGES]) {
  if (values.only && values.only !== part.kind) continue
  const { create, ...about } = part
  const pair =
    (part.kind === 'spot' ? values.pair : values['futures-pair']) ?? part.pair
  console.log(`\n${part.market}, ${pair}, on paper`)
  const plugin = create()
  await plugin.initialize?.({
    ...readKeys(part.market, exchange, {}),
    credentialId: REHEARSAL_ACCOUNT,
    mode: 'paper',
    country,
  })
  try {
    all.push(
      ...(await rehearse({
        ...about,
        plugin,
        pair,
        country,
        say: console.log,
      })),
    )
  } finally {
    await plugin.destroy?.()
  }
}

const failed = all.filter(({ ok }) => !ok)
console.log(
  failed.length === 0
    ? `\nAll ${all.length} steps went through.`
    : `\n${failed.length} of ${all.length} steps did not go through.`,
)
process.exit(failed.length === 0 ? 0 : 1)
