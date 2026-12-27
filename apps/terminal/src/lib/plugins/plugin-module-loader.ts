// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { validateManifest } from '@pairlens/shared/plugin-manifest-schema'
import { looksLikeZip, unpackPlugin } from '@pairlens/shared/plugin-package'
import {
  sha256Hex,
  verifyPluginSignature,
} from '@pairlens/shared/plugin-signing'
import { publisherKeyTier } from '@pairlens/shared/publisher-keys'

import { ModuleCache } from './module-cache'
import { getPinnedPublisherKeys } from './pinned-publisher-keys'
import { consentFor, permissionsOf } from './plugin-consent'
import {
  getLedgerEntry,
  getPluginTrust,
  setLedgerConsent,
} from './plugin-ledger'
import { loadPluginInSandbox } from './sandbox/sandboxed-plugin'
import { SANDBOX_IMPORT_ERROR_HINT } from './sandbox/protocol'
import type { CachedCode, CachedModuleMeta, Copy } from './module-cache'
import type { PluginPermissions, PluginTrustLevel } from './plugin-ledger'
import type { SandboxLoadPolicy } from './sandbox/protocol'
import type { PluginSignature } from '@pairlens/shared/plugin-signing'
import type {
  PluginInstallSource,
  RegistryListResponse,
  RegistryPluginEntry,
} from '@pairlens/shared/registry-types'
import type { PluginFactory, PluginManifest } from '@pairlens/plugin-system'

/**
 * Thrown when a plugin cannot run sandboxed because it imports host UI modules
 * (react, @pairlens/plugin-sdk, …) that only resolve in the main realm. The
 * installer catches this to offer the user an explicit full-trust grant.
 */
export class PluginFullTrustRequiredError extends Error {
  constructor(
    public readonly pluginId: string,
    message?: string,
  ) {
    super(
      message ??
        `Plugin '${pluginId}' requires full trust to run (it uses host UI modules).`,
    )
    this.name = 'PluginFullTrustRequiredError'
  }
}

// ── Plugin Module ───────────────────────────────────────────────────

export type PluginModule = {
  manifest: PluginManifest
  factory: PluginFactory
  getContributedComponents?: () => Record<string, unknown>
  /** Sandboxed modules: stop the worker when the module is not installed. */
  dispose?: () => void
}

/**
 * A module that was brought in just now. It loads, and nothing of it is on this
 * device yet: what is kept is what runs, so a version that turns out not to
 * start never takes the place of one that does.
 */
export type FreshModule = PluginModule & {
  /** It runs: put its stylesheet on the page and write it to this device. */
  keep: () => Promise<void>
}

// ── Version Info ────────────────────────────────────────────────────

export type VersionInfo = {
  pluginId: string
  currentVersion: string
  latestVersion: string
  moduleUrl: string
  moduleHash?: string
  styleUrl?: string
  styleHash?: string
  // Signature over the NEW version — required for the registry update path to
  // pass mandatory signature verification.
  signature?: string
  publisherKeyId?: string
}

/**
 * Clamp execution trust by the tier of the publisher key that verified the
 * module. Community-signed code can never run in the main realm — even if the
 * ledger (or a caller) says 'full', evaluation stays sandboxed.
 */
function clampTrustForKey(
  publisherKeyId: string,
  trust: PluginTrustLevel | undefined,
): PluginTrustLevel | undefined {
  return publisherKeyTier(publisherKeyId) === 'community' ? 'sandboxed' : trust
}

/**
 * How tightly to load a sandboxed module. Community-signed code always loads
 * hardened (no string-to-code paths), keyed off the key that VERIFIED the
 * bytes. Any plugin with a recorded consent is held to the hosts the user
 * approved, so an update that adds a host cannot use it before review.
 */
function sandboxPolicyFor(
  pluginId: string,
  publisherKeyId: string | undefined,
  consent?: PluginPermissions,
): SandboxLoadPolicy {
  const granted = consent ?? getLedgerEntry(pluginId)?.consent
  return {
    hardened: publisherKeyId
      ? publisherKeyTier(publisherKeyId) === 'community'
      : false,
    consentedHosts: granted?.hosts,
  }
}

// ── Module Loader ───────────────────────────────────────────────────

/**
 * Downloads carry no credentials. Registry modules are public, signed bytes
 * (verified below against keys pinned in the app), and the same loader
 * fetches manual installs from any URL the user pastes, so a session token
 * attached here would go to whatever host that URL names.
 */
export class PluginModuleLoader {
  private registryUrl: string
  private cache = new ModuleCache()

  constructor(registryUrl: string) {
    this.registryUrl = registryUrl
  }

  setRegistryUrl(url: string): void {
    this.registryUrl = url
  }

  // ── From the registry ───────────────────────────────────────────

  /** Download it, check its signature and see that it loads. */
  async fetchFromRegistry(
    entry: RegistryPluginEntry,
    trust?: PluginTrustLevel,
    /** What the user just approved on the install sheet, if it was shown. */
    consent?: PluginPermissions,
  ): Promise<FreshModule> {
    const { pluginModule, code } = await this.download(entry, trust, consent)
    return this.fresh(pluginModule, code)
  }

  /**
   * Download an update for the next start. The version that runs now stays on
   * this device until the new one has started once (`first-starts.ts`).
   */
  async stage(
    entry: RegistryPluginEntry,
    trust?: PluginTrustLevel,
  ): Promise<void> {
    const { pluginModule, code } = await this.download(entry, trust)
    // It loads, which is all that can be asked of it while the old one runs.
    pluginModule.dispose?.()
    await this.cache.write(entry.manifest.id, code, { keepEarlier: true })
  }

  private async download(
    entry: RegistryPluginEntry,
    trust?: PluginTrustLevel,
    consent?: PluginPermissions,
  ): Promise<{ pluginModule: PluginModule; code: CachedCode }> {
    if (!entry.moduleUrl) {
      throw new Error(
        `Plugin '${entry.manifest.id}' has no module URL in registry`,
      )
    }

    // Resolve moduleUrl against the registry base URL
    const moduleUrl = entry.moduleUrl.startsWith('http')
      ? entry.moduleUrl
      : `${this.registryUrl}${entry.moduleUrl}`

    const response = await fetch(moduleUrl)
    if (!response.ok) {
      throw new Error(
        `Failed to fetch plugin module: ${response.status} ${response.statusText}`,
      )
    }

    const moduleText = await response.text()
    const moduleHash = await sha256Hex(moduleText)

    // Integrity: hash must match the registry entry when present.
    if (entry.moduleHash && moduleHash !== entry.moduleHash) {
      throw new Error(
        `Integrity check failed for plugin '${entry.manifest.id}': expected ${entry.moduleHash}, got ${moduleHash}`,
      )
    }

    // Fetch styles first so the signature can cover them.
    let styleText: string | null = null
    if (entry.styleUrl) {
      styleText = await this.fetchStyle(entry.styleUrl, entry.styleHash)
    }

    // Signature is MANDATORY for registry installs — a compromised registry
    // cannot mint a key the terminal pins, and the payload binds
    // id + version + content hashes (no URL swap / downgrade / hash re-point).
    const signature = await this.verifyRegistrySignature(entry, {
      moduleText,
      styleText,
    })

    // A stylesheet is injected into the page itself, outside any sandbox. The
    // registry never builds one for a community plugin, so one arriving here
    // is refused rather than applied.
    if (
      styleText &&
      publisherKeyTier(signature.publisherKeyId) === 'community'
    ) {
      throw new Error(
        `Community plugin '${entry.manifest.id}' carries a stylesheet, which community plugins cannot ship`,
      )
    }

    const pluginModule = await this.evaluateModule(moduleText, {
      pluginId: entry.manifest.id,
      expected: {
        id: entry.manifest.id,
        version: entry.manifest.version,
      },
      // Community-signed modules are permanently sandbox-only: clamp whatever
      // the caller (or a tampered ledger) asked for. The tier comes from the
      // key that actually VERIFIED the bytes, not registry display metadata.
      trust: clampTrustForKey(signature.publisherKeyId, trust),
      policy: sandboxPolicyFor(
        entry.manifest.id,
        signature.publisherKeyId,
        consent,
      ),
    })

    return {
      pluginModule,
      code: {
        moduleText,
        styleText,
        meta: {
          pluginId: entry.manifest.id,
          version: entry.manifest.version,
          source: {
            type: 'registry',
            registryUrl: this.registryUrl,
            pluginId: entry.manifest.id,
            version: entry.manifest.version,
          },
          cachedAt: Date.now(),
          signature,
          moduleHash,
        },
      },
    }
  }

  private fresh(pluginModule: PluginModule, code: CachedCode): FreshModule {
    const { id } = pluginModule.manifest
    return {
      ...pluginModule,
      keep: async () => {
        this.showStyle(id, code.styleText)
        try {
          await this.cache.write(id, code)
        } catch {
          // Out of room, or no storage at all: it runs until this window closes.
          console.warn(
            `[plugins] Could not store '${id}': it will be gone after a restart`,
          )
        }
      },
    }
  }

  /**
   * Verify the detached Ed25519 signature on a registry entry against the
   * pinned publisher keys. Throws if the signature is missing or invalid.
   */
  private async verifyRegistrySignature(
    entry: RegistryPluginEntry,
    content: { moduleText: string; styleText: string | null },
  ): Promise<PluginSignature> {
    if (!entry.signature || !entry.publisherKeyId) {
      throw new Error(
        `Plugin '${entry.manifest.id}' is not signed — refusing to install. ` +
          `Registry plugins must carry a publisher signature.`,
      )
    }
    const keys = getPinnedPublisherKeys()
    const publicKey = keys[entry.publisherKeyId]
    if (!publicKey) {
      throw new Error(
        `Plugin '${entry.manifest.id}' is signed by unknown publisher key ` +
          `'${entry.publisherKeyId}' — refusing to install.`,
      )
    }
    const ok = await verifyPluginSignature(
      {
        pluginId: entry.manifest.id,
        version: entry.manifest.version,
        moduleText: content.moduleText,
        styleText: content.styleText,
      },
      entry.signature,
      publicKey,
    )
    if (!ok) {
      throw new Error(
        `Signature verification failed for plugin '${entry.manifest.id}' — refusing to install.`,
      )
    }
    return { signature: entry.signature, publisherKeyId: entry.publisherKeyId }
  }

  // ── Fetch from Arbitrary URL ────────────────────────────────────

  /**
   * Fetch a plugin from an arbitrary URL (manual install). Accepts either a
   * single-file ESM `.js` module or a `.zip` plugin package, told apart by the
   * zip magic bytes.
   */
  async fetchFromUrl(
    url: string,
    trust?: PluginTrustLevel,
  ): Promise<FreshModule> {
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(
        `Failed to fetch plugin: ${response.status} ${response.statusText}`,
      )
    }

    const buffer = new Uint8Array(await response.arrayBuffer())
    if (looksLikeZip(buffer)) {
      return this.loadPackageBytes(buffer, { type: 'manual', url }, trust)
    }

    const moduleText = new TextDecoder().decode(buffer)
    const pluginModule = await this.evaluateModule(moduleText, { trust })

    const { id: pluginId, version } = pluginModule.manifest
    return this.fresh(pluginModule, {
      moduleText,
      styleText: null,
      meta: {
        pluginId,
        version,
        source: { type: 'manual', url },
        cachedAt: Date.now(),
      },
    })
  }

  // ── Install from a .zip package ─────────────────────────────────

  /**
   * Load a plugin from raw `.zip` package bytes (manifest.json + module.js +
   * optional styles.css). Used by file and drag-drop imports.
   */
  async loadPackageBytes(
    bytes: Uint8Array,
    source: PluginInstallSource,
    trust?: PluginTrustLevel,
  ): Promise<FreshModule> {
    const pkg = unpackPlugin(bytes) // validates the manifest; throws on error
    const pluginModule = await this.evaluateModule(pkg.moduleText, {
      pluginId: pkg.manifest.id,
      expected: { id: pkg.manifest.id, version: pkg.manifest.version },
      trust,
    })
    const { id: pluginId, version } = pluginModule.manifest
    return this.fresh(pluginModule, {
      moduleText: pkg.moduleText,
      styleText: pkg.styleText ?? null,
      meta: { pluginId, version, source, cachedAt: Date.now() },
    })
  }

  /**
   * Evaluate a plugin from already-extracted module + style text (e.g. read
   * from a local plugins folder on desktop, where the folder — not IndexedDB —
   * is the source of truth, so no caching is needed).
   */
  async loadModuleWithStyle(
    moduleText: string,
    styleText?: string | null,
    pluginId?: string,
    trust?: PluginTrustLevel,
  ): Promise<PluginModule> {
    const mod = await this.evaluateModule(moduleText, { pluginId, trust })
    this.showStyle(mod.manifest.id, styleText ?? null)
    return mod
  }

  // ── Load from Cache ─────────────────────────────────────────────

  /**
   * Load a plugin from this device. Null when it is not here or does not load;
   * one that needs full trust throws, so that it can be asked for.
   */
  async loadCached(
    pluginId: string,
    trust?: PluginTrustLevel,
    copy: Copy = 'newest',
  ): Promise<PluginModule | null> {
    try {
      const code = await this.cache.read(pluginId, copy)
      if (!code) return null
      const { moduleText, styleText, meta } = code

      // Re-verify signatures for registry plugins on every load so a tampered
      // IndexedDB cache fails closed (privilege-escalation defense).
      if (meta?.source.type === 'registry') {
        const ok = await this.verifyCachedSignature(
          pluginId,
          meta,
          moduleText,
          styleText,
        )
        if (!ok) {
          console.warn(
            `[plugins] Cached module for '${pluginId}' failed signature re-verification — evicting`,
          )
          await this.cache.remove(pluginId, [copy])
          return null
        }
      }

      const publisherKeyId = meta?.signature?.publisherKeyId
      const mod = await this.evaluateModule(moduleText, {
        pluginId,
        expected: meta
          ? { id: meta.pluginId, version: meta.version }
          : undefined,
        // Same community clamp as a download — the cached signature was
        // re-verified above, so its key id is authoritative for this load.
        trust: publisherKeyId ? clampTrustForKey(publisherKeyId, trust) : trust,
        policy: sandboxPolicyFor(pluginId, publisherKeyId),
      })
      // A community plugin installed before install consent existed has no
      // record. Take what it runs with today as the baseline, so the next
      // update that asks for more is held for review like any other.
      if (
        publisherKeyId &&
        publisherKeyTier(publisherKeyId) === 'community' &&
        getLedgerEntry(pluginId) &&
        !getLedgerEntry(pluginId)?.consent
      ) {
        setLedgerConsent(
          pluginId,
          consentFor(permissionsOf(mod.manifest), mod.manifest.version),
        )
      }
      // An earlier version is only looked at here. See `trialFailed`.
      if (copy === 'newest') this.showStyle(pluginId, styleText)
      return mod
    } catch (err) {
      // Surface "needs full trust" so callers (boot, installer) can offer a
      // grant; all other failures are non-fatal (return null → skip).
      if (err instanceof PluginFullTrustRequiredError) throw err
      console.warn(
        `[plugins] '${pluginId}' did not load:`,
        err instanceof Error ? err.message : err,
      )
      return null
    }
  }

  // ── A version that has not run here yet ─────────────────────────

  /** The staged version, or null when the newest one has already run. */
  async onTrial(pluginId: string): Promise<{ version: string | null } | null> {
    try {
      return await this.cache.onTrial(pluginId)
    } catch {
      return null
    }
  }

  /** It started, so the version before it can go. */
  async trialPassed(pluginId: string): Promise<void> {
    await this.cache.dropEarlier(pluginId).catch(() => {})
  }

  /** It did not start: the version before it is the plugin again. */
  async trialFailed(pluginId: string): Promise<void> {
    try {
      const earlier = await this.cache.putEarlierBack(pluginId)
      if (earlier) this.showStyle(pluginId, earlier.styleText)
    } catch {
      // The next start finds the same two versions, and comes here again.
    }
  }

  /**
   * Re-verify a cached registry module against its stored signature + hash and
   * the currently-pinned publisher keys. Fails closed if metadata is missing.
   */
  private async verifyCachedSignature(
    pluginId: string,
    meta: CachedModuleMeta,
    moduleText: string,
    styleText: string | null,
  ): Promise<boolean> {
    if (!meta.signature || !meta.moduleHash) return false
    if ((await sha256Hex(moduleText)) !== meta.moduleHash) return false
    const publicKey = getPinnedPublisherKeys()[meta.signature.publisherKeyId]
    if (!publicKey) return false
    return verifyPluginSignature(
      { pluginId, version: meta.version, moduleText, styleText },
      meta.signature.signature,
      publicKey,
    )
  }

  // ── Check for Updates ───────────────────────────────────────────

  /**
   * Compare installed plugins against the registry in ONE request for the
   * whole catalog. Asking per plugin cost a fresh install about 70 requests,
   * half of them 404s (bundled plugins the registry does not list), and sent
   * the registry the id of every plugin on the device, local ones included.
   */
  async checkForUpdates(
    installed: ReadonlyArray<{ id: string; version: string }>,
  ): Promise<Array<VersionInfo>> {
    let catalog: Array<RegistryPluginEntry>
    try {
      const response = await fetch(`${this.registryUrl}/api/plugins`)
      if (!response.ok) return []
      catalog = ((await response.json()) as RegistryListResponse).plugins
    } catch {
      return []
    }

    const updates: Array<VersionInfo> = []
    for (const { id, version } of installed) {
      const entry = catalog.find((e) => e.manifest.id === id)
      if (!entry?.moduleUrl) continue

      const latestVersion = entry.latestVersion ?? entry.manifest.version
      if (latestVersion === version) continue

      updates.push({
        pluginId: id,
        currentVersion: version,
        latestVersion,
        moduleUrl: entry.moduleUrl,
        moduleHash: entry.moduleHash,
        styleUrl: entry.styleUrl,
        styleHash: entry.styleHash,
        signature: entry.signature,
        publisherKeyId: entry.publisherKeyId,
      })
    }
    return updates
  }

  // ── Evict Cache ─────────────────────────────────────────────────

  async evict(pluginId: string): Promise<void> {
    // Not being able to is no reason to stop an uninstall.
    await this.cache.remove(pluginId, ['newest', 'earlier']).catch(() => {})
    this.showStyle(pluginId, null)
  }

  // ── Private Helpers ─────────────────────────────────────────────

  /**
   * Evaluate a plugin module. Chooses the execution realm by trust:
   *
   * - **sandboxed** (default for every non-bootstrap plugin): the module runs
   *   in a dedicated Web Worker behind the capability bridge with an enforced
   *   network allowlist. It cannot reach the DOM, credential store, or Tauri
   *   keychain.
   * - **full** (explicit user grant): the module runs in the main realm
   *   (required for React UI contributions).
   *
   * Trust is resolved from the local ledger and fails closed to sandboxed —
   * an unknown/ungranted plugin is always sandboxed. Bootstrap plugins never
   * reach this method (they are installed from compiled factories).
   */
  async evaluateModule(
    moduleText: string,
    opts?: {
      pluginId?: string
      expected?: { id: string; version: string }
      /** Explicit trust override; when omitted, resolved from the ledger. */
      trust?: PluginTrustLevel
      /** Sandbox tightening for this load (hardening, consented hosts). */
      policy?: SandboxLoadPolicy
    },
  ): Promise<PluginModule> {
    const trust =
      opts?.trust ??
      (opts?.pluginId ? getPluginTrust(opts.pluginId) : 'sandboxed')
    if (trust === 'sandboxed') {
      try {
        const sandboxed = await loadPluginInSandbox(
          moduleText,
          opts?.expected,
          opts?.policy,
        )
        return {
          manifest: sandboxed.manifest,
          factory: sandboxed.factory,
          dispose: sandboxed.dispose,
        }
      } catch (err) {
        // A bare-import failure means the plugin needs the main realm — surface
        // a typed error so the installer can offer an explicit full-trust grant.
        if (
          err instanceof Error &&
          err.message.includes(SANDBOX_IMPORT_ERROR_HINT)
        ) {
          throw new PluginFullTrustRequiredError(
            opts?.pluginId ?? opts?.expected?.id ?? 'plugin',
            err.message,
          )
        }
        throw err
      }
    }
    return this.evaluateInMainRealm(moduleText, opts?.expected)
  }

  /**
   * Evaluate a plugin module in the MAIN realm via blob URL + dynamic import().
   * Only reached for bootstrap plugins (indirectly) and user-granted
   * full-trust plugins.
   *
   * **Constraint:** Plugin bundles must be single-file ESM with no dynamic
   * sub-imports (`import('./chunk.js')`). The blob URL is revoked after the
   * primary import resolves, so any deferred chunk imports would fail.
   * Plugin build configs should use `output.inlineDynamicImports: true`.
   */
  private async evaluateInMainRealm(
    moduleText: string,
    expected?: { id: string; version: string },
  ): Promise<PluginModule> {
    const blob = new Blob([moduleText], { type: 'application/javascript' })
    const blobUrl = URL.createObjectURL(blob)
    try {
      // Dynamic import — bare specifiers (react, @pairlens/plugin-sdk) are
      // resolved by the import map injected in __root.tsx <head>.
      const mod = await import(/* @vite-ignore */ blobUrl)

      if (!mod.manifest || typeof mod.createPlugin !== 'function') {
        throw new Error(
          'Plugin module must export `manifest` and `createPlugin`',
        )
      }

      // Validate the manifest of externally-loaded plugins before trusting it.
      const result = validateManifest(mod.manifest)
      if (!result.valid) {
        throw new Error(
          `Invalid plugin manifest:\n  - ${result.errors.join('\n  - ')}`,
        )
      }

      if (expected) {
        if (result.manifest.id !== expected.id) {
          throw new Error(
            `Plugin module declares id "${result.manifest.id}" but "${expected.id}" was expected`,
          )
        }
        if (result.manifest.version !== expected.version) {
          throw new Error(
            `Plugin module declares version "${result.manifest.version}" but "${expected.version}" was expected`,
          )
        }
      }

      return {
        manifest: result.manifest,
        factory: mod.createPlugin,
        getContributedComponents: mod.getContributedComponents,
      }
    } finally {
      URL.revokeObjectURL(blobUrl)
    }
  }

  /**
   * Fetch a plugin stylesheet and verify its integrity hash. Returns the CSS
   * text (so the caller can bind it into the signature) or null if the fetch
   * failed. Does NOT persist or inject — the caller decides after the
   * signature check passes.
   */
  private async fetchStyle(
    styleUrl: string,
    expectedHash?: string,
  ): Promise<string | null> {
    const resolvedUrl = styleUrl.startsWith('http')
      ? styleUrl
      : `${this.registryUrl}${styleUrl}`
    const response = await fetch(resolvedUrl)
    if (!response.ok) return null

    const cssText = await response.text()

    if (expectedHash) {
      const hash = await sha256Hex(cssText)
      if (hash !== expectedHash) {
        throw new Error(
          `CSS integrity check failed: expected ${expectedHash}, got ${hash}`,
        )
      }
    }

    return cssText
  }

  /** Put a plugin's stylesheet on the page, in place of the one it had. */
  showStyle(pluginId: string, cssText: string | null): void {
    document
      .querySelector(`style[data-plugin-id="${CSS.escape(pluginId)}"]`)
      ?.remove()
    if (!cssText) return
    const style = document.createElement('style')
    style.dataset.pluginId = pluginId
    style.textContent = cssText
    document.head.appendChild(style)
  }
}
