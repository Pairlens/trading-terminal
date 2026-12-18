// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a plugin's secret config lives: an AI provider key, a search key, a
 * Helius or CoinGlass key. Anything a manifest declares `type: 'secret'`.
 *
 * It used to live in the plugin ledger, which is plain localStorage, and the
 * ledger's `config` is synced to the App Server for a signed-in user. So a key
 * the UI said "stays on this device" sat in plain text and was uploaded. Now:
 *
 *   Desktop            The OS keychain, through `lib/keychain.ts`. Inside the
 *                      vault too when the user has turned one on.
 *   Browser, vault     `enc.v2` ciphertext under the vault key, same as an
 *                      exchange credential.
 *   Browser, no vault  This browser's storage, unencrypted, and the UI says so
 *                      in those words and offers the vault in one tap. A
 *                      provider key is revocable and spend-capped, and a
 *                      password step in front of the first AI answer costs
 *                      more people than it protects. Exchange keys keep the
 *                      stricter rule: they are never written without a vault.
 *
 * In every case the secret never enters the ledger and never reaches the App
 * Server: the ledger strips declared secret fields on write, and the API
 * client and the sync coordinator strip them again on the way out.
 *
 * A sealed vault is "come back when it is open", never "there is no key":
 * reads leave the cache as it was, writes throw `VaultSealedError`, and
 * `startPluginSecretsSync` settles everything the moment the vault opens.
 */
import { useSyncExternalStore } from 'react'

import { getLedger, saveLedger, setLedgerConfig } from './plugin-ledger'
import {
  PLUGIN_SECRETS_INDEX_KEY,
  parsePluginSecretIndex,
  parsePluginSecretSlot,
  pluginSecretSlot,
  secretFieldsOf,
  splitSecretConfig,
  stripSecretConfig,
} from './plugin-secret-fields'
import { deleteCredential, getCredential, saveCredential } from '@/lib/keychain'
import { isStandalone } from '@/lib/platform'
import {
  ensureVaultLoaded,
  getVaultState,
  subscribeVault,
  useVaultState,
} from '@/lib/security/vault/vault-session'

/**
 * The browser's no-vault tier: one JSON object, slot → value. Deliberately
 * outside `pairlens:keychain:`, whose contract is "ciphertext or nothing".
 */
export const DEVICE_SECRETS_STORAGE_KEY = 'pairlens:plugin-secrets'

/** Where a secret saved right now lands. */
export type PluginSecretTier = 'keychain' | 'vault' | 'device'

// ── In-memory view ──────────────────────────────────────────────────
//
// Activation, the gates and the forms are synchronous, and the stores behind
// this are not, so there is a cache. It holds what `hydratePluginSecrets`
// could read and what this window wrote since.

let cache = new Map<string, Record<string, string>>()
/** Secrets exist that could not be read yet (the vault is sealed). */
let locked = false
let version = 0
const listeners = new Set<() => void>()

function emit(): void {
  version++
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Bumps whenever a stored secret changes. For `useSyncExternalStore`. */
export function usePluginSecretsVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  )
}

/** The stored secrets of one plugin, as far as this window can read them. */
export function getPluginSecrets(pluginId: string): Record<string, string> {
  return cache.get(pluginId) ?? {}
}

/** True while stored secrets are waiting for the vault to be unlocked. */
export function pluginSecretsLocked(): boolean {
  return locked
}

/**
 * A config with the plugin's stored secrets filled in.
 *
 * A field the config already carries wins, even when it is `''`: a form hands
 * over exactly what the user sees, so an emptied key field means "no key",
 * not "the old one". Configs read from the ledger or the server never carry
 * the field at all, which is what lets the stored value through.
 */
export function withStoredSecrets(
  pluginId: string,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const stored = cache.get(pluginId)
  if (!stored) return config
  let out: Record<string, unknown> | null = null
  for (const [field, value] of Object.entries(stored)) {
    if (config[field] !== undefined) continue
    out ??= { ...config }
    out[field] = value
  }
  return out ?? config
}

// ── The browser's no-vault tier ─────────────────────────────────────

function readDeviceStore(): Record<string, string> {
  if (isStandalone || typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(DEVICE_SECRETS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null) return {}
    const out: Record<string, string> = {}
    for (const [slot, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && parsePluginSecretSlot(slot)) {
        out[slot] = value
      }
    }
    return out
  } catch {
    return {}
  }
}

function writeDeviceStore(store: Record<string, string>): void {
  if (Object.keys(store).length === 0) {
    localStorage.removeItem(DEVICE_SECRETS_STORAGE_KEY)
    return
  }
  localStorage.setItem(DEVICE_SECRETS_STORAGE_KEY, JSON.stringify(store))
}

/** How many secrets sit in this browser unencrypted. Zero on desktop. */
export function unprotectedSecretCount(): number {
  return Object.keys(readDeviceStore()).length
}

// ── Tier ────────────────────────────────────────────────────────────

/**
 * Authoritative, and therefore async: it awaits the vault record, exactly as
 * `mustEnrollFirst` does and for the same reason.
 */
export async function pluginSecretTier(): Promise<PluginSecretTier> {
  if (isStandalone) return 'keychain'
  return (await ensureVaultLoaded()) ? 'vault' : 'device'
}

/** The same answer for paint. Never used to decide where a write goes. */
export function usePluginSecretTier(): PluginSecretTier {
  const vault = useVaultState()
  if (isStandalone) return 'keychain'
  return vault.enrolled ? 'vault' : 'device'
}

// ── Reading ─────────────────────────────────────────────────────────

function put(
  target: Map<string, Record<string, string>>,
  slot: string,
  value: string,
): void {
  const parsed = parsePluginSecretSlot(slot)
  if (!parsed) return
  const entry = target.get(parsed.pluginId) ?? {}
  entry[parsed.field] = value
  target.set(parsed.pluginId, entry)
}

/**
 * Read every stored secret into the cache. Safe to call at any time.
 *
 * Never throws. A sealed vault (or a keychain that will not answer) leaves
 * `pluginSecretsLocked()` true and whatever the no-vault tier holds in the
 * cache, so boot carries on and the unlock path finishes the job.
 */
export async function hydratePluginSecrets(): Promise<void> {
  const next = new Map<string, Record<string, string>>()
  for (const [slot, value] of Object.entries(readDeviceStore())) {
    put(next, slot, value)
  }
  let sealed = false
  try {
    const slots = parsePluginSecretIndex(
      await getCredential(PLUGIN_SECRETS_INDEX_KEY),
    )
    for (const slot of slots) {
      const value = await getCredential(slot)
      // Vaulted values are written after device ones here, so they win.
      if (value) put(next, slot, value)
    }
  } catch {
    sealed = true
  }
  cache = next
  locked = sealed
  emit()
}

// ── Writing ─────────────────────────────────────────────────────────

async function readIndex(): Promise<Set<string>> {
  return new Set(
    parsePluginSecretIndex(await getCredential(PLUGIN_SECRETS_INDEX_KEY)),
  )
}

async function writeIndex(index: Set<string>): Promise<void> {
  if (index.size === 0) {
    await deleteCredential(PLUGIN_SECRETS_INDEX_KEY)
    return
  }
  await saveCredential(
    PLUGIN_SECRETS_INDEX_KEY,
    JSON.stringify([...index].sort()),
  )
}

function setCached(pluginId: string, field: string, value: string | null) {
  const entry = { ...(cache.get(pluginId) ?? {}) }
  if (value === null) delete entry[field]
  else entry[field] = value
  if (Object.keys(entry).length === 0) cache.delete(pluginId)
  else cache.set(pluginId, entry)
}

/**
 * Store (string) or delete (null) secret fields of one plugin.
 *
 * Throws `VaultSealedError` when a vault exists and is sealed. Nothing is
 * written in that case: an un-vaulted copy next to a vault is exactly the
 * state the vault exists to rule out.
 */
export async function writePluginSecrets(
  pluginId: string,
  secrets: Record<string, string | null>,
): Promise<void> {
  const entries = Object.entries(secrets)
  if (entries.length === 0) return

  if ((await pluginSecretTier()) === 'device') {
    const store = readDeviceStore()
    for (const [field, value] of entries) {
      const slot = pluginSecretSlot(pluginId, field)
      if (value === null) delete store[slot]
      else store[slot] = value
    }
    writeDeviceStore(store)
  } else {
    // The index is the only way the desktop keychain can be enumerated, and
    // enrolling or removing a vault walks it. So a slot is listed BEFORE its
    // value is written and unlisted AFTER it is deleted: a crash in between
    // leaves an index entry that reads as empty, never a key nothing knows
    // about.
    const index = await readIndex()
    const adding = entries.filter(([, value]) => value !== null)
    const removing = entries.filter(([, value]) => value === null)
    let grew = false
    for (const [field] of adding) {
      const slot = pluginSecretSlot(pluginId, field)
      if (!index.has(slot)) {
        index.add(slot)
        grew = true
      }
    }
    if (grew) await writeIndex(index)
    for (const [field, value] of adding) {
      await saveCredential(pluginSecretSlot(pluginId, field), value as string)
    }
    let shrank = false
    for (const [field] of removing) {
      const slot = pluginSecretSlot(pluginId, field)
      if (!index.has(slot)) continue
      await deleteCredential(slot)
      index.delete(slot)
      shrank = true
    }
    if (shrank) await writeIndex(index)

    // A copy left in the no-vault tier would outlive the move into the vault.
    if (!isStandalone) {
      const store = readDeviceStore()
      let dropped = false
      for (const [field] of entries) {
        const slot = pluginSecretSlot(pluginId, field)
        if (slot in store) {
          delete store[slot]
          dropped = true
        }
      }
      if (dropped) writeDeviceStore(store)
    }
  }

  for (const [field, value] of entries) setCached(pluginId, field, value)
  emit()
}

/**
 * Save a plugin's config: secrets to the secret store, the rest to the
 * ledger. Returns the part that is safe to send to the App Server.
 *
 * The config is taken literally. A declared secret field that is blank or
 * missing deletes the stored value, which is how clearing an optional key in
 * a form removes it.
 */
export async function persistPluginConfig(
  pluginId: string,
  config: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { plain, secrets } = splitSecretConfig(pluginId, config)
  await writePluginSecrets(pluginId, secrets)
  setLedgerConfig(pluginId, plain)
  return plain
}

/**
 * Forget every stored secret of a plugin (uninstall). Best effort: an
 * uninstall must not stall on a keychain that will not answer.
 */
export async function deletePluginSecrets(pluginId: string): Promise<void> {
  const slots = new Set<string>()
  for (const field of secretFieldsOf(pluginId)) {
    slots.add(pluginSecretSlot(pluginId, field))
  }
  for (const field of Object.keys(cache.get(pluginId) ?? {})) {
    slots.add(pluginSecretSlot(pluginId, field))
  }

  try {
    if (!isStandalone) {
      const store = readDeviceStore()
      let dropped = false
      for (const slot of Object.keys(store)) {
        if (parsePluginSecretSlot(slot)?.pluginId !== pluginId) continue
        delete store[slot]
        dropped = true
      }
      if (dropped) writeDeviceStore(store)
    }
  } catch {
    // Best effort.
  }

  let index: Set<string> | null = null
  try {
    index = await readIndex()
    for (const slot of index) {
      if (parsePluginSecretSlot(slot)?.pluginId === pluginId) slots.add(slot)
    }
  } catch {
    // Sealed: the values can still be deleted, the index entry goes stale and
    // reads as empty.
  }
  for (const slot of slots) {
    try {
      await deleteCredential(slot)
    } catch {
      // Best effort.
    }
    index?.delete(slot)
  }
  if (index) {
    try {
      await writeIndex(index)
    } catch {
      // Best effort.
    }
  }

  if (cache.delete(pluginId)) emit()
}

// ── Moving what is already stored ───────────────────────────────────

/**
 * Move secrets an older build left in the plugin ledger into the secret
 * store, then strip them from the ledger. Returns the plugins it cleaned.
 *
 * A value is only removed from the ledger after it has been read back from
 * where it went. If the vault is sealed nothing moves and the ledger keeps
 * its copy until the next call, which the unlock path makes.
 */
export async function migrateLedgerSecrets(): Promise<Array<string>> {
  const moved: Array<string> = []
  for (const entry of Object.values(getLedger())) {
    const fields = secretFieldsOf(entry.pluginId)
    if (fields.size === 0) continue
    const config = entry.config
    if (![...fields].some((field) => field in config)) continue

    const { secrets } = splitSecretConfig(entry.pluginId, config)
    const stored = cache.get(entry.pluginId) ?? {}
    // A value already in the secret store was written by this build and is
    // newer than anything the ledger still carries.
    const incoming: Record<string, string> = {}
    for (const [field, value] of Object.entries(secrets)) {
      if (value !== null && stored[field] === undefined) incoming[field] = value
    }
    try {
      await writePluginSecrets(entry.pluginId, incoming)
      if (!(await landed(entry.pluginId, incoming))) continue
    } catch {
      continue
    }
    moved.push(entry.pluginId)
  }

  if (moved.length > 0) {
    // Re-read: the awaits above gave every other writer a turn.
    const ledger = getLedger()
    for (const pluginId of moved) {
      const entry = ledger[pluginId]
      if (entry) entry.config = stripSecretConfig(pluginId, entry.config)
    }
    saveLedger(ledger)
  }
  return moved
}

async function landed(
  pluginId: string,
  secrets: Record<string, string>,
): Promise<boolean> {
  const entries = Object.entries(secrets)
  if (entries.length === 0) return true
  if ((await pluginSecretTier()) === 'device') {
    const store = readDeviceStore()
    return entries.every(
      ([field, value]) => store[pluginSecretSlot(pluginId, field)] === value,
    )
  }
  for (const [field, value] of entries) {
    if ((await getCredential(pluginSecretSlot(pluginId, field))) !== value) {
      return false
    }
  }
  return true
}

/**
 * Browser: move every secret out of the no-vault tier into the vault. A no-op
 * until a vault exists and is open. Returns how many moved.
 */
export async function protectDeviceSecrets(): Promise<number> {
  if (isStandalone) return 0
  const store = readDeviceStore()
  const slots = Object.keys(store)
  if (slots.length === 0) return 0
  if ((await pluginSecretTier()) !== 'vault') return 0

  const byPlugin = new Map<string, Record<string, string>>()
  for (const slot of slots) put(byPlugin, slot, store[slot])
  let count = 0
  for (const [pluginId, secrets] of byPlugin) {
    try {
      // Routes to the vault and removes the device copy in one step.
      await writePluginSecrets(pluginId, secrets)
      count += Object.keys(secrets).length
    } catch {
      // Sealed. The unlock path calls again.
      return count
    }
  }
  return count
}

// ── Following the vault ─────────────────────────────────────────────

let settling: Promise<void> = Promise.resolve()

/**
 * Bring everything into its final place: read what can be read, move ledger
 * leftovers out, move no-vault secrets into the vault if there is one.
 * Serialised, so two vault events cannot interleave their writes.
 */
export function settlePluginSecrets(): Promise<void> {
  settling = settling
    .catch(() => {})
    .then(async () => {
      await hydratePluginSecrets()
      await migrateLedgerSecrets()
      await protectDeviceSecrets()
    })
  return settling
}

/**
 * Re-settle whenever the vault opens or is created, then tell the caller,
 * which re-activates the plugins that were waiting for a key.
 */
export function startPluginSecretsSync(onSettled: () => void): () => void {
  let wasOpen = isOpen()
  return subscribeVault(() => {
    const open = isOpen()
    if (open === wasOpen) return
    wasOpen = open
    if (!open) return
    void settlePluginSecrets().then(onSettled, () => {})
  })
}

function isOpen(): boolean {
  const vault = getVaultState()
  return vault.enrolled && vault.unlocked
}

/** @internal Test hook. */
export function __resetPluginSecretsForTests(): void {
  cache = new Map()
  locked = false
  settling = Promise.resolve()
  listeners.clear()
}
