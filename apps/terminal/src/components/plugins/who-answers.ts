// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every question the terminal asks its plugins, and who would answer it.
 *
 * Most questions leave nothing to decide: a book or an order goes to the venue
 * on screen, and there is one of it. What is worth a row is a question that
 * more than one plugin can answer, so those are told apart here, by the same
 * rules the resolver uses, from what the manifests declare.
 */
import { CAPABILITY_META } from '@pairlens/shared/capability-meta'

import { needsDesktop } from './plugin-names'
import type {
  CapabilityId,
  PluginCapabilityDeclaration,
  PluginInstance,
} from '@pairlens/plugin-system'
import type { CapabilityMeta } from '@pairlens/shared/capability-meta'
import { missingConfigHint } from '@/lib/plugins/config-requirements'

/** `ready` answers. The rest say what is missing before it can. */
export type AnswererState = 'ready' | 'desktop' | 'key' | 'off'

export type Answerer = { plugin: PluginInstance; state: AnswererState }

export type AnswerLine = {
  /** '*' for the order that counts everywhere, or one market's id. */
  market: string
  /** First one first, the ones that cannot answer now included. */
  line: Array<Answerer>
  /** The user put them in this order. */
  own: boolean
  /** The order they stand in by themselves. */
  automatic: Array<string>
}

export type AnswerRow = {
  meta: CapabilityMeta
  general: AnswerLine | null
  /** The asset class they all serve, where venues answer for the others. */
  only: string | null
  markets: Array<AnswerLine>
}

export type WhoAnswers = {
  /** More than one can answer: these can be put in order. */
  choose: Array<AnswerRow>
  /** All of them answer at once, and the terminal uses every answer. */
  together: Array<{ meta: CapabilityMeta; line: Array<Answerer> }>
  /** The venue on screen answers. `waiting` is set while none of them can. */
  perVenue: Array<{ meta: CapabilityMeta; waiting: Answerer | null }>
  /** One plugin answers, or nobody does yet. */
  single: Array<{ meta: CapabilityMeta; answerer: Answerer | null }>
}

const TOGETHER: ReadonlySet<CapabilityId> = new Set([
  'market-data:ticker-snapshot',
  'market-data:discovery:search',
  'chart:indicator',
  'workflow:step-types',
  'workspace-store:catalog',
  'notification:channel',
])

/** Chosen in places of their own: the theme wall and the assistant's switch. */
const ELSEWHERE: ReadonlySet<CapabilityId> = new Set([
  'theme:override',
  'ai:inference',
])

type Provider = Answerer & {
  decls: Array<PluginCapabilityDeclaration>
  assetClass: string | null
}

function stateOf(plugin: PluginInstance): AnswererState {
  if (plugin.status === 'active') return 'ready'
  if (needsDesktop(plugin.manifest)) return 'desktop'
  return missingConfigHint(plugin.manifest) !== null ? 'key' : 'off'
}

/** The declaration that counts for a market; `undefined` asks for any. */
function declFor(provider: Provider, market: string | undefined) {
  return provider.decls.find(
    (d) =>
      d.markets.includes('*') ||
      (market !== undefined && d.markets.includes(market)),
  )
}

const names = (provider: Provider, market: string) =>
  provider.decls.some((d) => d.markets.includes(market))

const isGeneral = (provider: Provider) =>
  provider.decls.some((d) => d.markets.includes('*'))

/** Two plugins that say what they trade, and say different things, never meet. */
const meets = (a: Provider, b: Provider) =>
  a.assetClass === null ||
  b.assetClass === null ||
  a.assetClass === b.assetClass

/**
 * In the order they are asked. Whoever cannot answer keeps the place the user
 * gave them, and goes to the back where the user gave none.
 */
function inLine(
  providers: ReadonlyArray<Provider>,
  market: string,
  own: ReadonlyArray<string>,
): Array<Answerer> {
  const scope = market === '*' ? undefined : market
  const priority = (p: Provider) => {
    const decl = declFor(p, scope) ?? p.decls[0]
    return decl.priority
  }
  const place = (p: Provider) => {
    const at = own.indexOf(p.plugin.manifest.id)
    return at < 0 ? own.length : at
  }
  return [...providers]
    .sort(
      (a, b) =>
        place(a) - place(b) ||
        Number(a.state !== 'ready') - Number(b.state !== 'ready') ||
        priority(a) - priority(b),
    )
    .map(({ plugin, state }) => ({ plugin, state }))
}

export function whoAnswers(
  installed: ReadonlyArray<PluginInstance>,
  orderOf: (capability: CapabilityId, market: string) => ReadonlyArray<string>,
): WhoAnswers {
  const out: WhoAnswers = {
    choose: [],
    together: [],
    perVenue: [],
    single: [],
  }

  for (const meta of CAPABILITY_META) {
    if (ELSEWHERE.has(meta.id)) continue

    const providers: Array<Provider> = []
    for (const plugin of installed) {
      const decls = plugin.manifest.capabilities.filter((c) => c.id === meta.id)
      if (decls.length === 0) continue
      const declared = plugin.manifest.metadata?.['assetClass']
      providers.push({
        plugin,
        state: stateOf(plugin),
        decls,
        assetClass: typeof declared === 'string' ? declared : null,
      })
    }

    if (TOGETHER.has(meta.id) && providers.length > 1) {
      out.together.push({ meta, line: inLine(providers, '*', []) })
      continue
    }

    const lineFor = (
      rivals: ReadonlyArray<Provider>,
      market: string,
    ): AnswerLine => {
      const own = orderOf(meta.id, market)
      return {
        market,
        line: inLine(rivals, market, own),
        own: own.length > 0,
        automatic: inLine(rivals, market, []).map(
          ({ plugin }) => plugin.manifest.id,
        ),
      }
    }

    const general = providers.filter(isGeneral)
    const concrete = [
      ...new Set(
        providers.flatMap((p) =>
          p.decls.flatMap((d) => d.markets.filter((m) => m !== '*')),
        ),
      ),
    ].sort()

    // The plugins that would meet over each market.
    const byMarket = concrete.flatMap((market) => {
      const serving = providers.filter((p) => names(p, market) || isGeneral(p))
      const rivals = serving.filter((p) =>
        serving.some(
          (q) =>
            q !== p && (names(p, market) || names(q, market)) && meets(p, q),
        ),
      )
      return rivals.length > 1 ? [{ market, rivals }] : []
    })

    // Nobody serves every market, yet the same few meet on each one they share:
    // that is one choice, not one per market.
    const shared = byMarket.at(0)?.rivals
    const oneChoice =
      general.length === 0 &&
      shared !== undefined &&
      byMarket.every(
        ({ rivals }) =>
          rivals.length === shared.length &&
          rivals.every((p) => shared.includes(p)),
      )

    if (general.length > 1 || byMarket.length > 0) {
      const everywhere = oneChoice ? shared : general
      const only = everywhere[0]?.assetClass ?? null
      out.choose.push({
        meta,
        general: everywhere.length > 0 ? lineFor(everywhere, '*') : null,
        only:
          only !== null &&
          everywhere.every((p) => p.assetClass === only) &&
          providers.some((p) => !everywhere.includes(p))
            ? only
            : null,
        markets: oneChoice
          ? []
          : byMarket.map(({ market, rivals }) => lineFor(rivals, market)),
      })
      continue
    }

    if (general.length === 1 || providers.length === 0) {
      out.single.push({ meta, answerer: general[0] ?? null })
      continue
    }

    out.perVenue.push({
      meta,
      waiting: providers.some((p) => p.state === 'ready') ? null : providers[0],
    })
  }

  return out
}

/** What a market is called: by the plugin that brings it, where there is one. */
export function marketPlugin(
  market: string,
  installed: ReadonlyArray<PluginInstance>,
): PluginInstance | undefined {
  return installed.find(
    ({ manifest }) =>
      manifest.id === `${market}-market-connector` ||
      manifest.id === `${market}-dex-connector`,
  )
}
