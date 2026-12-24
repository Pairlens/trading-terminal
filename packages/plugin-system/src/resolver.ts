// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  CapabilityId,
  CapabilityQuery,
  PluginInstance,
  ResolvedPlugin,
  UserPluginOrder,
  UserPluginPin,
} from './types.ts'

export class PluginResolver {
  private plugins: Map<string, PluginInstance> = new Map()
  /**
   * Who the user wants asked, in the order they put them in.
   * Key format: "capability|market" -> plugin ids, first one first.
   *
   * It need not name everyone. Whoever is not in it comes after, by priority,
   * so a plugin installed later joins the back of the line instead of being
   * left out of it.
   */
  private userOrders: Map<string, Array<string>> = new Map()

  registerPlugin(plugin: PluginInstance): void {
    this.plugins.set(plugin.manifest.id, plugin)
  }

  /**
   * Forget a plugin. Pins are deliberately left alone: unregistering is also
   * how a plugin is *replaced* (the dev zip re-import path uninstalls and
   * reinstalls the same id), so dropping pins here would silently discard the
   * user's routing choice on every reload of a plugin under development.
   * A real uninstall clears the pin locally and on the server through
   * `uninstallPluginEverywhere`, which is the one owner of that cleanup.
   */
  unregisterPlugin(pluginId: string): void {
    this.plugins.delete(pluginId)
  }

  setUserOrder(
    capability: CapabilityId,
    market: string,
    pluginIds: ReadonlyArray<string>,
  ): void {
    const key = `${capability}|${market}`
    if (pluginIds.length === 0) this.userOrders.delete(key)
    else this.userOrders.set(key, [...new Set(pluginIds)])
  }

  /** The user's own order, or an empty list where they never made one. */
  getUserOrder(capability: CapabilityId, market: string): Array<string> {
    return [...(this.userOrders.get(`${capability}|${market}`) ?? [])]
  }

  getUserOrders(): Array<UserPluginOrder> {
    return Array.from(this.userOrders.entries()).map(([key, pluginIds]) => {
      const [capability, market] = key.split('|')
      return {
        capability: capability as CapabilityId,
        market,
        pluginIds: [...pluginIds],
      }
    })
  }

  /** Puts one plugin first and leaves the rest of the order as it was. */
  setUserPin(capability: CapabilityId, market: string, pluginId: string): void {
    this.setUserOrder(capability, market, [
      pluginId,
      ...this.getUserOrder(capability, market),
    ])
  }

  removeUserPin(capability: CapabilityId, market: string): void {
    this.userOrders.delete(`${capability}|${market}`)
  }

  getUserPins(): Array<UserPluginPin> {
    return this.getUserOrders().map(({ capability, market, pluginIds }) => ({
      capability,
      market,
      pluginId: pluginIds[0],
    }))
  }

  clearAllPins(): void {
    this.userOrders.clear()
  }

  isPinned(capability: CapabilityId, market: string): string | null {
    return this.userOrders.get(`${capability}|${market}`)?.[0] ?? null
  }

  /**
   * Does this plugin trade the kind of market being asked about?
   *
   * Only ever narrows, and only when BOTH sides say something: a query with no
   * class matches everything, and so does a plugin that declares none. That is
   * what keeps this invisible to every caller that existed before it, while
   * letting an asset class that shares a market id with another one stop losing
   * to it.
   *
   * The concrete case: 'ethereum' is a DEX venue and an NFT venue. Both declare
   * `trading:orders` on it, the DEX connector at a higher priority, and
   * `trading:orders` is side-effecting so there is no walk to a runner-up. An
   * NFT order was therefore handed to a swap router that split the contract
   * address on a dash, found no quote leg, and refused. The market-ref module's
   * own header describes the same failure from the other direction: a crypto
   * pair routed to a stock venue because one string could not say which kind of
   * asset it named.
   */
  private classMatches(
    query: CapabilityQuery,
    plugin: PluginInstance,
  ): boolean {
    if (query.assetClass === undefined) return true
    const declared = plugin.manifest.metadata?.['assetClass']
    if (typeof declared !== 'string') return true
    return declared === query.assetClass
  }

  private getCandidates(query: CapabilityQuery): Array<PluginInstance> {
    const results: Array<PluginInstance> = []

    for (const plugin of this.plugins.values()) {
      for (const decl of plugin.manifest.capabilities) {
        if (decl.id !== query.capability) continue

        // Match market: a wildcard plugin ('*') serves any request, including
        // an unspecified market (e.g. the global instrument catalog). A
        // market-specific plugin (e.g. ['jupiter']) only matches when that exact
        // market is queried — it must NOT win an unspecified/wildcard request,
        // otherwise a niche connector shadows the global provider.
        const marketMatches =
          decl.markets.includes('*') ||
          (query.market !== undefined && decl.markets.includes(query.market))

        if (marketMatches && this.classMatches(query, plugin)) {
          results.push(plugin)
          break // Only add each plugin once even if it declares the capability multiple times
        }
      }
    }

    return results
  }

  /**
   * The line for one question: who is asked first, who steps in after.
   *
   * By declared priority (lower goes first), then the user's order over it. An
   * order made for this very market is taken as it is. One made for every
   * market ("*") moves plugins only among their equals: those that name the
   * market keep their place ahead of the ones that serve any. Someone who puts
   * DexPaprika before GeckoTerminal is choosing between two sources of on-chain
   * data, not asking for OKX's own candles to come from somewhere else.
   */
  private inLine(
    active: ReadonlyArray<PluginInstance>,
    query: CapabilityQuery,
  ): Array<PluginInstance> {
    const byPriority = [...active].sort(
      (a, b) => this.getPriority(a, query) - this.getPriority(b, query),
    )

    const forMarket =
      query.market === undefined
        ? undefined
        : this.userOrders.get(`${query.capability}|${query.market}`)
    if (forMarket !== undefined) return putInOrder(byPriority, forMarket)

    const forAll = this.userOrders.get(`${query.capability}|*`)
    if (forAll === undefined) return byPriority

    const named = byPriority.filter((p) => this.namesMarket(p, query))
    const own = putInOrder(named, forAll)
    const any = putInOrder(
      byPriority.filter((p) => !named.includes(p)),
      forAll,
    )
    return byPriority.map((p) =>
      named.includes(p) ? own.shift()! : any.shift()!,
    )
  }

  // Resolve single best plugin (singleton capabilities)
  resolve(query: CapabilityQuery): ResolvedPlugin | null {
    const active = this.getCandidates(query).filter(
      (p) => p.status === 'active',
    )
    if (active.length === 0) return null
    const [plugin, ...fallbacks] = this.inLine(active, query)
    return { plugin, fallbacks }
  }

  // Resolve all plugins (broadcast capabilities)
  resolveAll(query: CapabilityQuery): Array<PluginInstance> {
    const candidates = this.getCandidates(query)
    const active = candidates.filter((p) => p.status === 'active')

    return [...active].sort(
      (a, b) => this.getPriority(a, query) - this.getPriority(b, query),
    )
  }

  // Get all registered plugins
  getPlugins(): Array<PluginInstance> {
    return Array.from(this.plugins.values())
  }

  // Get plugin by ID
  getPlugin(id: string): PluginInstance | undefined {
    return this.plugins.get(id)
  }

  /** Does the declaration that answers this query name its market? */
  private namesMarket(plugin: PluginInstance, query: CapabilityQuery): boolean {
    const decl = this.declarationFor(plugin, query)
    return decl !== undefined && !decl.markets.includes('*')
  }

  /** The first declaration that serves the query is the one that counts. */
  private declarationFor(plugin: PluginInstance, query: CapabilityQuery) {
    return plugin.manifest.capabilities.find(
      (decl) =>
        decl.id === query.capability &&
        (decl.markets.includes('*') ||
          (query.market !== undefined && decl.markets.includes(query.market))),
    )
  }

  // Get the declared priority for a plugin for a given query
  private getPriority(plugin: PluginInstance, query: CapabilityQuery): number {
    // Should never fall back for a valid candidate; lowest priority as safety
    return this.declarationFor(plugin, query)?.priority ?? 99
  }
}

/** The plugins an order names go first, in its order; the rest stay behind. */
function putInOrder(
  plugins: ReadonlyArray<PluginInstance>,
  order: ReadonlyArray<string>,
): Array<PluginInstance> {
  const first = order.flatMap(
    (id) => plugins.find((p) => p.manifest.id === id) ?? [],
  )
  return [...first, ...plugins.filter((p) => !first.includes(p))]
}
