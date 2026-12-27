// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Plugin install ledger — the device-local source of truth for *which plugins
 * are installed, their source, enabled state, config, and version*.
 *
 * This is what makes every plugin a real install unit (VS Code built-in model):
 *  - Bootstrap (compiled-in) plugins are **seeded** into the ledger on first run
 *    so the app is usefully populated out of the box.
 *  - Uninstalling a bootstrap plugin leaves a **tombstone** so it does not
 *    reappear on the next boot, even though its code still ships in the binary.
 *  - Reinstalling one clears that tombstone (`reviveBootstrapEntry`) and the
 *    Plugin Store installs it straight from the compiled-in bundle, so a
 *    bundled plugin stays a bundled plugin across an uninstall/reinstall round
 *    trip instead of being rewritten as a registry download.
 *  - Registry / URL / local plugins are recorded with their source so boot can
 *    re-load their code from the right backend (IndexedDB cache or disk).
 *
 * The ledger persists locally (works fully signed-out). `enabled` + `config` are
 * additionally synced to the App Server when signed in; `source` / `version` /
 * `tombstoned` are local-only metadata.
 *
 * `config` never holds a secret. This is plain localStorage and it is synced,
 * so a field a manifest declares `type: 'secret'` (an AI provider key, a
 * search key) is stripped on every config write here and lives in
 * `plugin-secrets.ts` instead. Callers save a config through
 * `persistPluginConfig`, which routes the secrets before it calls
 * `setLedgerConfig`; the strip below is the backstop for a call site that
 * forgets, and it fails safe: a forgotten secret is dropped, never stored.
 */
import { stripSecretConfig } from './plugin-secret-fields'

export type PluginSourceKind = 'bootstrap' | 'registry' | 'url' | 'local'

/**
 * Execution trust for a plugin's code.
 * - 'sandboxed' — evaluated in a dedicated Web Worker behind the capability
 *   bridge with an enforced network allowlist. Default for every
 *   non-bootstrap plugin.
 * - 'full' — evaluated in the main realm (required for React UI
 *   contributions). Only set by an explicit user grant.
 * Bootstrap plugins are compiled into the app and never consult this.
 */
export type PluginTrustLevel = 'sandboxed' | 'full'

export type PluginLedgerEntry = {
  pluginId: string
  source: PluginSourceKind
  enabled: boolean
  config: Record<string, unknown>
  version: string
  /** Set when the user uninstalls a bootstrap plugin — boot skips re-seeding it. */
  tombstoned?: boolean
  /** Execution trust; absent = 'sandboxed' for non-bootstrap plugins. */
  trust?: PluginTrustLevel
  /**
   * What the user agreed to when they installed (or last reviewed) a
   * community plugin, or any plugin with remote panels. An update that asks
   * for more runs with this subset until the user approves the rest. See
   * `plugin-consent.ts`.
   */
  consent?: PluginConsent
}

/** The permissions a plugin asks for, in the terms the install sheet shows. */
export type PluginPermissions = {
  /** Network hosts from `manifest.network.hosts`. */
  hosts: Array<string>
  /** Ids of panels declared `render: 'remote'`. */
  panels: Array<string>
  /** Workspace context those panels read, e.g. `workspace:active-pair`. */
  context: Array<string>
}

export type PluginConsent = PluginPermissions & {
  /** The version the user approved. */
  version: string
  approvedAt: number
}

export type PluginLedger = Record<string, PluginLedgerEntry>

const LEDGER_KEY = 'pairlens:plugin-ledger'

// ── Read / write ────────────────────────────────────────────────────

export function getLedger(): PluginLedger {
  try {
    const raw = localStorage.getItem(LEDGER_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as PluginLedger
  } catch {
    return {}
  }
}

export function saveLedger(ledger: PluginLedger): void {
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger))
  } catch {
    // Storage full — non-fatal; ledger lives in memory for this session.
  }
}

export function getLedgerEntry(pluginId: string): PluginLedgerEntry | null {
  return getLedger()[pluginId] ?? null
}

/**
 * Whether a plugin that is not running yet is only still loading.
 *
 * Bundled plugins are up before the terminal first asks what is running, so
 * one that is missing by then is gone. A plugin from the Store, a file or a dev
 * server loads after them: it is on its way for as long as it is installed on
 * this device and switched on.
 */
export function mayStillStart(pluginId: string): boolean {
  const entry = getLedgerEntry(pluginId)
  return entry !== null && entry.source !== 'bootstrap' && entry.enabled
}

// ── Mutations ───────────────────────────────────────────────────────

export function upsertLedgerEntry(
  entry: Partial<PluginLedgerEntry> & {
    pluginId: string
    source: PluginSourceKind
    version: string
  },
): PluginLedgerEntry {
  const ledger = getLedger()
  const prev = ledger[entry.pluginId]
  const merged: PluginLedgerEntry = {
    pluginId: entry.pluginId,
    source: entry.source,
    version: entry.version,
    enabled: entry.enabled ?? prev?.enabled ?? true,
    config: entry.config
      ? stripSecretConfig(entry.pluginId, entry.config)
      : (prev?.config ?? {}),
    // An explicit upsert (install) clears any prior tombstone unless told otherwise.
    tombstoned: entry.tombstoned ?? false,
    // Trust survives reinstalls/updates unless explicitly changed.
    trust: entry.trust ?? prev?.trust,
    // So does consent: an update never widens it by itself.
    consent: entry.consent ?? prev?.consent,
  }
  ledger[entry.pluginId] = merged
  saveLedger(ledger)
  return merged
}

export function setLedgerConsent(
  pluginId: string,
  consent: PluginConsent,
): void {
  const ledger = getLedger()
  const entry = ledger[pluginId]
  if (!entry) return
  entry.consent = consent
  saveLedger(ledger)
}

export function setLedgerEnabled(pluginId: string, enabled: boolean): void {
  const ledger = getLedger()
  const entry = ledger[pluginId]
  if (!entry) return
  entry.enabled = enabled
  saveLedger(ledger)
}

/** An update started, so the ledger says the version that runs. */
export function setLedgerVersion(pluginId: string, version: string): void {
  const ledger = getLedger()
  const entry = ledger[pluginId]
  if (!entry) return
  entry.version = version
  saveLedger(ledger)
}

export function setLedgerConfig(
  pluginId: string,
  config: Record<string, unknown>,
): void {
  const ledger = getLedger()
  const entry = ledger[pluginId]
  if (!entry) return
  entry.config = stripSecretConfig(pluginId, config)
  saveLedger(ledger)
}

/**
 * Uninstall a plugin from the ledger.
 *
 * - Bootstrap plugins are **tombstoned** (entry kept, marked uninstalled) so
 *   they are not re-seeded on boot.
 * - Non-bootstrap plugins are removed outright (their code lives in the cache /
 *   on disk and is evicted separately by the caller).
 */
export function removeFromLedger(pluginId: string): void {
  const ledger = getLedger()
  const entry = ledger[pluginId]
  if (!entry) return
  if (entry.source === 'bootstrap') {
    entry.enabled = false
    entry.tombstoned = true
  } else {
    delete ledger[pluginId]
  }
  saveLedger(ledger)
}

/**
 * Reinstall a bundled plugin the user had uninstalled: clear the tombstone and
 * switch it back on, keeping whatever config the row already carried.
 *
 * A missing row is created rather than treated as an error — a plugin can be
 * uninstalled on one build and reappear in a later one, and the caller has
 * already checked that the id is part of the shipped bundle.
 */
export function reviveBootstrapEntry(
  pluginId: string,
  version: string,
): PluginLedgerEntry {
  const ledger = getLedger()
  const prev = ledger[pluginId]
  const revived: PluginLedgerEntry = {
    pluginId,
    source: 'bootstrap',
    enabled: true,
    config: prev?.config ?? {},
    version,
    tombstoned: false,
    trust: prev?.trust,
  }
  ledger[pluginId] = revived
  saveLedger(ledger)
  return revived
}

/**
 * Resolve the execution trust for a plugin loaded through the module loader.
 * Fail closed: unknown plugins and plugins without an explicit grant are
 * sandboxed. (Bootstrap plugins never go through the module loader.)
 */
export function getPluginTrust(pluginId: string): PluginTrustLevel {
  return getLedger()[pluginId]?.trust === 'full' ? 'full' : 'sandboxed'
}

export function setPluginTrust(
  pluginId: string,
  trust: PluginTrustLevel,
): void {
  const ledger = getLedger()
  const entry = ledger[pluginId]
  if (!entry) return
  entry.trust = trust
  saveLedger(ledger)
}

// Capabilities whose plugins render React components (via
// getContributedComponents), so they cannot run in a DOM-less sandbox worker.
const MAIN_REALM_CAPABILITIES = new Set([
  'workflow:step-types',
  'notification:channel',
])

/**
 * True when a plugin can only run in the main realm — it contributes React UI
 * (panels / status-bar items / settings pages) or a capability that renders
 * components. Such plugins require an explicit full-trust grant; they cannot be
 * sandboxed (workers have no DOM, React, or host import map).
 *
 * The one exception is a panel declared `render: 'remote'`: it renders inside
 * the sandbox worker with `@pairlens/plugin-ui` and the terminal draws it from
 * a closed element list, so no plugin code reaches the page. A plugin whose
 * panels are ALL remote stays sandboxed. One React panel among them still
 * needs full trust, because that one runs on the page.
 */
export function pluginRequiresFullTrust(manifest: {
  contributes?: {
    panels?: Array<unknown>
    statusBarItems?: Array<unknown>
    settings?: Array<unknown>
  }
  capabilities?: Array<{ id: string }>
}): boolean {
  const c = manifest.contributes
  if (c?.statusBarItems?.length || c?.settings?.length) return true
  if (c?.panels?.some((panel) => !isRemotePanelEntry(panel))) return true
  return (
    manifest.capabilities?.some((cap) => MAIN_REALM_CAPABILITIES.has(cap.id)) ??
    false
  )
}

/** A manifest panel entry that renders from the sandbox (remote UI). */
export function isRemotePanelEntry(panel: unknown): boolean {
  return (
    typeof panel === 'object' &&
    panel !== null &&
    (panel as { render?: unknown }).render === 'remote'
  )
}

export function isTombstoned(pluginId: string): boolean {
  return getLedger()[pluginId]?.tombstoned === true
}

/** Reset to defaults: drop all non-bootstrap entries and clear tombstones so
 *  the bootstrap set is fully re-seeded on the next boot. */
export function clearTombstonesAndRemoteEntries(): void {
  const ledger = getLedger()
  for (const [id, entry] of Object.entries(ledger)) {
    if (entry.source === 'bootstrap') {
      entry.tombstoned = false
      entry.enabled = true
    } else {
      delete ledger[id]
    }
  }
  saveLedger(ledger)
}

// ── Seeding & queries ───────────────────────────────────────────────

/**
 * Seed the ledger with the bootstrap (compiled-in) plugins on first run.
 * Existing entries are preserved (respecting prior enable/disable + tombstones).
 */
export function seedBootstrap(
  bootstrap: Array<{ pluginId: string; version: string }>,
): PluginLedger {
  const ledger = getLedger()
  let changed = false
  for (const { pluginId, version } of bootstrap) {
    const existing = ledger[pluginId]
    if (existing) {
      // Keep prior state; refresh the known version of the shipped binary.
      if (existing.source === 'bootstrap' && existing.version !== version) {
        existing.version = version
        changed = true
      }
      continue
    }
    ledger[pluginId] = {
      pluginId,
      source: 'bootstrap',
      enabled: true,
      config: {},
      version,
    }
    changed = true
  }
  if (changed) saveLedger(ledger)
  return ledger
}

/** All entries that should be installed at boot (not tombstoned). */
export function getInstallableEntries(): Array<PluginLedgerEntry> {
  return Object.values(getLedger()).filter((e) => !e.tombstoned)
}
