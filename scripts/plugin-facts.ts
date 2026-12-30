// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the pages of the plugins (/plugins/kraken) say that is not a matter of
// words: timeframes, the fields of a key, the panels and boards a plugin adds,
// the countries a venue refuses. Read from the terminal's own code, because this
// site cannot load forty connectors to print their timeframes.
//
//   bun run facts          writes src/components/plugins/facts.json
//   bun run facts --check  only says whether that file is up to date
//   bun run facts --pairs  also counts the pairs of every venue, today
//
// `src/components/plugins/__tests__/facts.test.ts` fails when the file is behind
// the code, so a changed connector reminds whoever changed it.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { upbitHost } from '../packages/exchange-connectors/src/exchanges/upbit-hosts'
import * as connectors from '../packages/plugins/src/index'
import { venueAccess } from '../packages/plugins/src/venue-access'
import { COUNTRIES } from '../apps/terminal/src/lib/countries'
import {
  BOOTSTRAP_PLUGINS,
  CHATGPT_BOOTSTRAP_PLUGIN,
} from '../apps/terminal/src/lib/plugins/bootstrap-bundle'
import { CREDENTIAL_SCHEMAS } from '../apps/terminal/src/stores/credentials-store'
import en from '../apps/terminal/src/locales/en/translation.json'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type { PluginManifest } from '@pairlens/plugin-system/types'
import type {
  Board,
  Facts,
  Pairs,
  Panel,
} from '../apps/marketing/src/components/plugins/facts'

const ROOT = join(import.meta.dir, '..')
const OUT = join(import.meta.dir, '../apps/marketing/src/components/plugins')

/** `panes.orderBook` in the terminal's own English. */
function say(key: string | undefined): string | undefined {
  let at: unknown = en
  for (const step of key?.split('.') ?? ['']) {
    at = (at as Record<string, unknown> | undefined)?.[step]
  }
  return typeof at === 'string' ? at : undefined
}

const manifests: ReadonlyArray<PluginManifest> = [
  ...BOOTSTRAP_PLUGINS,
  CHATGPT_BOOTSTRAP_PLUGIN,
].map(({ manifest }) => manifest)

const adapters = new Map(
  Object.entries(connectors)
    .filter(([name]) => name.endsWith('_ADAPTER_INFO'))
    .map(([, info]) => {
      const adapter = info as MarketAdapterInfo
      return [adapter.marketId, adapter] as const
    }),
)

/** Where somebody reads the code of a plugin. */
function codeOf(id: string): string {
  const plugins = 'packages/plugins/src'
  const venue = id.replace(/-market-connector$/, '')
  // On our own library an exchange and its futures are one file. First, because
  // the file it had on ccxt stays for a release longer.
  const exchange = venue.replace(/-futures$/, '')
  const found = [
    `${plugins}/exchange-connector/${exchange}.ts`,
    `${plugins}/ccxt-connector/venues/${venue}.ts`,
    `${plugins}/ccxt-futures-connector/venues/${venue}.ts`,
    `${plugins}/prediction-connector/venues/${venue}.ts`,
    `${plugins}/${id}`,
    `${plugins}/themes/${id}`,
    ...(/-dex-connector$/.test(id) ? [`${plugins}/evm-dex-connector`] : []),
    `apps/terminal/src/lib/indicators/${id}-plugin.ts`,
    `apps/terminal/src/lib/workspace-store/${id.replace(/^pairlens-/, '')}-store-plugin.ts`,
  ].find((path) => existsSync(join(ROOT, path)))
  if (!found) throw new Error(`Where is the code of ${id}?`)
  return found
}

const PANES = new Map<string, Panel>()
for (const { contributes } of manifests) {
  for (const {
    id,
    label,
    labelKey,
    descriptionKey,
    description,
  } of contributes?.panels ?? []) {
    PANES.set(id, {
      name: say(labelKey) ?? String(label),
      text: say(descriptionKey) ?? (description ? String(description) : ''),
    })
  }
}
const paneName = (type: string) => PANES.get(type)?.name ?? type

function boardsOf({ contributes }: PluginManifest): Array<Board> | undefined {
  const boards = contributes?.workspaces?.map((board) => ({
    name: board.name,
    columns: board.layout.columns.map(({ widthPercent, cells }) => ({
      width: widthPercent,
      cells: cells.map(({ heightPercent, panes }) => ({
        height: heightPercent,
        panes: panes.map(({ type }) => paneName(type)),
      })),
    })),
  }))
  return boards?.length ? boards : undefined
}

function venueOf(id: string): string | undefined {
  const venue = id.replace(/-(?:market|dex|nft)-connector$/, '')
  return venue === id ? undefined : venue
}

function factsOf(manifest: PluginManifest): Facts {
  const { id, name, version, capabilities } = manifest
  const metadata = manifest.metadata ?? {}
  const venue = venueOf(id)
  const adapter = venue ? adapters.get(venue) : undefined
  const alias = metadata['credentialAlias'] as string | undefined
  const schema = venue ? CREDENTIAL_SCHEMAS[alias ?? venue] : undefined
  const access = (kind: string) =>
    venue
      ? COUNTRIES.filter(({ code }) => venueAccess(venue, code).kind === kind)
          .map(({ code }) => code)
          .sort()
          .join(' ')
      : ''
  const refused = access('refused')
  const look = access('look')
  const model = Object.values(manifest.config ?? {}).find(({ label }) =>
    label.startsWith('Model'),
  )?.default
  const panels = manifest.contributes?.panels?.map((panel) =>
    PANES.get(panel.id),
  )
  return {
    name,
    version,
    code: codeOf(id),
    can: capabilities.map((it) => it.id),
    // Those on our own exchange library say it in the manifest alone.
    ...((adapter || metadata['timeframes']) && {
      timeframes: [
        ...(adapter?.supportedTimeframes ??
          (metadata['timeframes'] as MarketAdapterInfo['supportedTimeframes'])),
      ],
      stops:
        adapter?.triggerOrders === true || Boolean(metadata['triggerOrders']),
    }),
    ...(metadata['maxLeverage'] !== undefined && {
      leverage: metadata['maxLeverage'] as number,
    }),
    ...(schema && {
      key: {
        fields: schema.fields.map(({ label }) => label),
        paper:
          schema.modes.includes('paper') && metadata['paperTrading'] !== false,
        ...(alias && { of: alias }),
      },
    }),
    ...(refused && { refused }),
    ...(look && { look }),
    ...(model !== undefined && { model: String(model) }),
    ...(panels?.length && { panels: panels as Array<Panel> }),
    ...(manifest.contributes?.workspaces?.length && {
      boards: boardsOf(manifest),
    }),
  }
}

/** Everything the code says, by plugin id. */
export const readFacts = (): Record<string, Facts> =>
  Object.fromEntries(manifests.map((it) => [it.id, factsOf(it)]))

/** The public list the terminal itself downloads. It says which pairs each venue
 * lists, and nothing about prices. */
async function countPairs(): Promise<Pairs> {
  const base = 'https://api.pairlens.finance'
  const get = async (path: string) => (await fetch(`${base}${path}`)).json()
  const { url } = await get('/api/instruments/index')
  const { builtAt, pairs } = await get(new URL(url, base).pathname)
  const venues: Pairs['venues'] = {}
  for (const { base: coin, quote, venues: at } of pairs) {
    // Bitfinex keeps a few pairs for its own tests.
    if (/^TEST/.test(coin) || /^TEST/.test(quote)) continue
    for (const venue of Object.keys(at)) {
      const count = (venues[venue] ??= { pairs: 0, coins: 0, quotes: {} })
      count.pairs++
      count.quotes[quote] = (count.quotes[quote] ?? 0) + 1
    }
  }
  for (const [venue, count] of Object.entries(venues)) {
    const coins = new Set<string>()
    for (const pair of pairs) if (venue in pair.venues) coins.add(pair.base)
    count.coins = [...coins].filter((coin) => !/^TEST/.test(coin)).length
    count.quotes = Object.fromEntries(
      Object.entries(count.quotes)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5),
    )
  }
  // The list counts the Korean Upbit, which the plugin does not talk to.
  const upbit = { Singapore: 'SG', Indonesia: 'ID', Thailand: 'TH' }
  venues.upbit.sites = Object.fromEntries(
    await Promise.all(
      Object.entries(upbit).map(async ([place, code]) => {
        const site = `https://${upbitHost(code)}/v1/market/all`
        const markets = (await (await fetch(site)).json()) as Array<unknown>
        return [place, markets.length] as const
      }),
    ),
  )
  // Hyperliquid is not on the list, so it is asked itself.
  const asked = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'meta' }),
  })
  if (!asked.ok) throw new Error(`Hyperliquid says ${asked.status}`)
  const { universe } = (await asked.json()) as {
    universe: Array<{ isDelisted?: boolean }>
  }
  const open = universe.filter(({ isDelisted }) => !isDelisted).length
  venues.hyperliquid = { pairs: open, coins: open, quotes: { USDC: open } }
  // The list has OKX's perpetuals in USDT, and not the ones in dollars.
  const futures = await fetch(
    'https://www.okx.com/api/v5/public/instruments?instType=FUTURES',
  )
  if (!futures.ok) throw new Error(`OKX says ${futures.status}`)
  const { data } = (await futures.json()) as {
    data: Array<{ instFamily: string; state: string }>
  }
  const inDollars = data
    .filter(
      ({ instFamily, state }) => /_XPERP$/.test(instFamily) && state === 'live',
    )
    .map(({ instFamily }) => instFamily.split('-')[0])
  const okx = venues['okx-futures']
  const inTether = pairs
    .filter((pair: { venues: object }) => 'okx-futures' in pair.venues)
    .map(({ base: coin }: { base: string }) => coin)
  okx.pairs += inDollars.length
  okx.coins = new Set([...inTether, ...inDollars]).size
  okx.quotes.USD = inDollars.length
  return {
    day: new Date(builtAt).toISOString().slice(0, 10),
    venues: Object.fromEntries(
      Object.entries(venues).sort(([a], [b]) => a.localeCompare(b)),
    ),
  }
}

if (import.meta.main) {
  const save = async (name: string, value: unknown) => {
    const file = Bun.file(join(OUT, name))
    const text = JSON.stringify(value, null, 2)
    if (!Bun.argv.includes('--check')) await file.write(`${text}\n`)
    // Prettier folds the file its own way, so only what it says is compared.
    else if (JSON.stringify(await file.json(), null, 2) !== text) {
      console.error(`${name} is behind the code. Run "bun run facts" there.`)
      process.exit(1)
    }
  }
  await save('facts.json', readFacts())
  if (Bun.argv.includes('--pairs')) await save('pairs.json', await countPairs())
}
