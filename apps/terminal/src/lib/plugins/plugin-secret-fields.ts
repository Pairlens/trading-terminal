// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which plugin config fields are secrets, and what they are called at rest.
 *
 * A leaf on purpose: no imports beyond types, so the ledger, the API client,
 * the sync coordinator and the vault can all ask "is this field a secret?"
 * without pulling each other in. The storage itself lives in
 * `plugin-secrets.ts`.
 *
 * The test for "secret" is the manifest, never the field's name: a config
 * field declared `type: 'secret'` is one, and nothing else is. Guessing from
 * names like `apiKey` would both miss a third-party plugin's `token` and
 * mangle somebody's harmless `keyboardLayout`.
 */

/** The part of a manifest this module reads. */
export type SecretManifest = {
  id: string
  config?: Record<string, { type: string }>
}

/** Keychain slot holding the list of every stored plugin secret. */
export const PLUGIN_SECRETS_INDEX_KEY = 'plugin-secrets:index'

const SLOT_PREFIX = 'plugin-secret:'

/**
 * The keychain slot for one secret field of one plugin.
 *
 * Both halves are percent-encoded so the `/` between them is unambiguous for
 * any plugin id or field key a third-party manifest can carry.
 */
export function pluginSecretSlot(pluginId: string, field: string): string {
  return `${SLOT_PREFIX}${encodeURIComponent(pluginId)}/${encodeURIComponent(field)}`
}

export function parsePluginSecretSlot(
  slot: string,
): { pluginId: string; field: string } | null {
  if (!slot.startsWith(SLOT_PREFIX)) return null
  const body = slot.slice(SLOT_PREFIX.length)
  const cut = body.indexOf('/')
  if (cut <= 0 || cut === body.length - 1) return null
  try {
    return {
      pluginId: decodeURIComponent(body.slice(0, cut)),
      field: decodeURIComponent(body.slice(cut + 1)),
    }
  } catch {
    return null
  }
}

/** The index slot's JSON, as slot keys. Anything malformed is dropped. */
export function parsePluginSecretIndex(raw: string | null): Array<string> {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (slot): slot is string =>
        typeof slot === 'string' && parsePluginSecretSlot(slot) !== null,
    )
  } catch {
    return []
  }
}

// ── Which fields are secret ─────────────────────────────────────────

const declared = new Map<string, ReadonlySet<string>>()
let lookup: ((pluginId: string) => SecretManifest | undefined) | null = null

const NONE: ReadonlySet<string> = new Set()

function secretKeysOf(manifest: SecretManifest): ReadonlySet<string> {
  const keys = new Set<string>()
  for (const [key, field] of Object.entries(manifest.config ?? {})) {
    if (field.type === 'secret') keys.add(key)
  }
  return keys
}

/** Record a manifest's secret fields. Bundled manifests are registered at boot. */
export function registerSecretFields(manifest: SecretManifest): void {
  declared.set(manifest.id, secretKeysOf(manifest))
}

/**
 * Where to find the manifest of a plugin that was installed at run time (a
 * registry, URL or local plugin). Set once by the plugin provider.
 */
export function setSecretManifestLookup(
  fn: ((pluginId: string) => SecretManifest | undefined) | null,
): void {
  lookup = fn
}

/** The secret config keys of one plugin. Empty when the plugin is unknown. */
export function secretFieldsOf(pluginId: string): ReadonlySet<string> {
  const live = lookup?.(pluginId)
  if (live) {
    const keys = secretKeysOf(live)
    declared.set(pluginId, keys)
    return keys
  }
  return declared.get(pluginId) ?? NONE
}

/** A secret worth storing: a non-blank string. Trimmed, because a pasted key
 *  with a trailing newline is the same key and fails every request. */
function secretValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * Split a config into the part that may be written to the ledger and synced,
 * and the secrets that may not.
 *
 * `secrets` carries every declared secret field: a string to store, or null
 * when the config holds no value for it (cleared, or never set).
 */
export function splitSecretConfig(
  pluginId: string,
  config: Record<string, unknown>,
): {
  plain: Record<string, unknown>
  secrets: Record<string, string | null>
} {
  const fields = secretFieldsOf(pluginId)
  const plain: Record<string, unknown> = {}
  const secrets: Record<string, string | null> = {}
  for (const field of fields) secrets[field] = null
  for (const [key, value] of Object.entries(config)) {
    if (fields.has(key)) secrets[key] = secretValue(value)
    else plain[key] = value
  }
  return { plain, secrets }
}

/** A config with every declared secret field removed. */
export function stripSecretConfig(
  pluginId: string,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const fields = secretFieldsOf(pluginId)
  if (fields.size === 0) return config
  let found = false
  for (const key of fields) {
    if (key in config) {
      found = true
      break
    }
  }
  if (!found) return config
  const plain: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(config)) {
    if (!fields.has(key)) plain[key] = value
  }
  return plain
}

/** True when the config carries a value for any declared secret field. */
export function hasSecretValues(
  pluginId: string,
  config: Record<string, unknown>,
): boolean {
  for (const key of secretFieldsOf(pluginId)) {
    if (secretValue(config[key]) !== null) return true
  }
  return false
}

/** @internal Test hook: forget every registered manifest and the lookup. */
export function __resetSecretFieldsForTests(): void {
  declared.clear()
  lookup = null
}
