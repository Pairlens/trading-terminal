// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where an AI provider key ends up, against the real keychain, the real vault
 * crypto and a fake localStorage.
 *
 * What this file exists to keep true: a field a manifest declares
 * `type: 'secret'` is never in the plugin ledger and never in anything sent to
 * the App Server. Both used to be false. The ledger is plain localStorage and
 * its `config` is synced, so a key the wizard said "stays on this device" sat
 * there in plain text and was uploaded for a signed-in user.
 *
 * The browser path is the one under test, because it has all three states
 * (no vault, vault open, vault sealed). Desktop differs only in which store
 * the bytes go to, which `keychain-vault.test.ts` already covers.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'

const storage = installBrowserGlobals()

const {
  PLUGIN_SECRETS_INDEX_KEY,
  __resetSecretFieldsForTests,
  hasSecretValues,
  parsePluginSecretSlot,
  pluginSecretSlot,
  registerSecretFields,
  setSecretManifestLookup,
  splitSecretConfig,
  stripSecretConfig,
} = await import('../plugin-secret-fields')
const {
  DEVICE_SECRETS_STORAGE_KEY,
  __resetPluginSecretsForTests,
  deletePluginSecrets,
  getPluginSecrets,
  hydratePluginSecrets,
  persistPluginConfig,
  pluginSecretsLocked,
  pluginSecretTier,
  settlePluginSecrets,
  startPluginSecretsSync,
  unprotectedSecretCount,
  withStoredSecrets,
  writePluginSecrets,
} = await import('../plugin-secrets')
const { getLedgerEntry, setLedgerConfig, upsertLedgerEntry } =
  await import('../plugin-ledger')
const { listIndexedKeys } = await import('../../security/vault/vault-values')
const { getCredential } = await import('@/lib/keychain')
const { CIPHER_V2, generateRawDek, importDek, randomBytes, toBase64 } =
  await import('../../security/vault/vault-crypto')
const { VaultSealedError } = await import('../../security/vault/vault-errors')
const { __resetVaultSessionForTests, sealVault, setDek, setVaultRecord } =
  await import('../../security/vault/vault-session')

const KEYCHAIN = 'pairlens:keychain:'
const LEDGER = 'pairlens:plugin-ledger'
const KEY = 'sk-test-0123456789abcdef'

const OPENAI = {
  id: 'openai-inference',
  config: { apiKey: { type: 'secret' }, model: { type: 'string' } },
}
const HELIUS = {
  id: 'helius-rpc-provider',
  config: { apiKey: { type: 'secret' } },
}

const record = {
  v: 1 as const,
  state: 'ready' as const,
  revision: 1,
  prfSalt: toBase64(randomBytes(32)),
  webauthnUserId: toBase64(randomBytes(32)),
  createdAt: 1,
  protectors: [
    {
      id: 'p1',
      type: 'password' as const,
      createdAt: 1,
      label: 'Password',
      kdf: 'PBKDF2-SHA256' as const,
      iterations: 1_000,
      salt: 'c2FsdA==',
      iv: 'aXY=',
      wrapped: 'dw==',
    },
  ],
}

let dek: CryptoKey

function noVault(): void {
  setVaultRecord(null, { broadcast: false })
}
function unlock(): void {
  setVaultRecord(record, { broadcast: false })
  setDek(dek, { broadcast: false, proven: true })
}
function seal(): void {
  setVaultRecord(record, { broadcast: false })
  sealVault({ broadcast: false })
}

/** The whole of localStorage as one string: "is the key anywhere readable?" */
function everything(): string {
  return JSON.stringify(storage.snapshot())
}

function installed(pluginId: string, config: Record<string, unknown> = {}) {
  upsertLedgerEntry({
    pluginId,
    source: 'bootstrap',
    version: '1.0.0',
    config,
  })
}

/** A ledger row exactly as a build before the secret store wrote it. */
function legacyLedger(pluginId: string, config: Record<string, unknown>) {
  storage.setItem(
    LEDGER,
    JSON.stringify({
      [pluginId]: {
        pluginId,
        source: 'bootstrap',
        enabled: true,
        version: '1.0.0',
        config,
      },
    }),
  )
}

beforeEach(async () => {
  storage.clear()
  __resetVaultSessionForTests()
  __resetPluginSecretsForTests()
  __resetSecretFieldsForTests()
  registerSecretFields(OPENAI)
  registerSecretFields(HELIUS)
  dek = await importDek(generateRawDek())
})

describe('which fields are secret', () => {
  test('the manifest decides, never the field name', () => {
    registerSecretFields({
      id: 'odd',
      config: { token: { type: 'secret' }, apiKey: { type: 'string' } },
    })
    const { plain, secrets } = splitSecretConfig('odd', {
      token: 't-1',
      apiKey: 'not-a-secret-here',
    })
    expect(plain).toEqual({ apiKey: 'not-a-secret-here' })
    expect(secrets).toEqual({ token: 't-1' })
  })

  test('a pasted key is trimmed, and a blank one is "no key"', () => {
    expect(
      splitSecretConfig(OPENAI.id, { apiKey: `  ${KEY}\n` }).secrets,
    ).toEqual({ apiKey: KEY })
    expect(splitSecretConfig(OPENAI.id, { apiKey: '   ' }).secrets).toEqual({
      apiKey: null,
    })
    expect(splitSecretConfig(OPENAI.id, { model: 'gpt' }).secrets).toEqual({
      apiKey: null,
    })
  })

  test('stripping removes the field and leaves the rest alone', () => {
    expect(stripSecretConfig(OPENAI.id, { apiKey: KEY, model: 'gpt' })).toEqual(
      { model: 'gpt' },
    )
    const untouched = { model: 'gpt' }
    expect(stripSecretConfig(OPENAI.id, untouched)).toBe(untouched)
    expect(hasSecretValues(OPENAI.id, { apiKey: KEY })).toBe(true)
    expect(hasSecretValues(OPENAI.id, { apiKey: '' })).toBe(false)
  })

  test('an unknown plugin has no secret fields', () => {
    const config = { apiKey: KEY }
    expect(stripSecretConfig('never-heard-of-it', config)).toBe(config)
  })

  test('a plugin installed at run time is found through the manager', () => {
    setSecretManifestLookup((id) =>
      id === 'community-thing'
        ? { id, config: { secret: { type: 'secret' } } }
        : undefined,
    )
    expect(stripSecretConfig('community-thing', { secret: 's', n: 1 })).toEqual(
      { n: 1 },
    )
  })

  test('slot names survive any plugin id or field key', () => {
    const slot = pluginSecretSlot('@scope/name:1', 'api/key')
    expect(parsePluginSecretSlot(slot)).toEqual({
      pluginId: '@scope/name:1',
      field: 'api/key',
    })
    expect(parsePluginSecretSlot('cred:okx')).toBeNull()
  })
})

describe('the ledger never holds a secret', () => {
  test('setLedgerConfig drops it even when a caller hands it over', () => {
    installed(OPENAI.id)
    setLedgerConfig(OPENAI.id, { apiKey: KEY, model: 'gpt' })
    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({ model: 'gpt' })
    expect(everything()).not.toContain(KEY)
  })

  test('so does an install that carries a config', () => {
    installed(OPENAI.id, { apiKey: KEY, model: 'gpt' })
    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({ model: 'gpt' })
    expect(everything()).not.toContain(KEY)
  })
})

describe('browser with no vault', () => {
  beforeEach(noVault)

  test('the key lands in this browser, outside the ledger and the keychain prefix', async () => {
    installed(OPENAI.id)
    expect(await pluginSecretTier()).toBe('device')
    const synced = await persistPluginConfig(OPENAI.id, {
      apiKey: KEY,
      model: 'gpt',
    })

    // What is offered to the App Server.
    expect(synced).toEqual({ model: 'gpt' })
    // What the ledger holds.
    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({ model: 'gpt' })
    expect(storage.getItem(LEDGER)).not.toContain(KEY)
    // Where it went, and that the keychain's "ciphertext or nothing" holds.
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toContain(KEY)
    expect(
      Object.keys(storage.snapshot()).filter((k) => k.startsWith(KEYCHAIN)),
    ).toEqual([])
    expect(unprotectedSecretCount()).toBe(1)
  })

  test('a reload reads it back', async () => {
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })
    __resetPluginSecretsForTests()
    expect(getPluginSecrets(OPENAI.id)).toEqual({})

    await hydratePluginSecrets()
    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: KEY })
    expect(pluginSecretsLocked()).toBe(false)
  })

  test('saving a blank key removes the stored one', async () => {
    installed(HELIUS.id)
    await persistPluginConfig(HELIUS.id, { apiKey: KEY })
    await persistPluginConfig(HELIUS.id, { apiKey: '' })
    expect(getPluginSecrets(HELIUS.id)).toEqual({})
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toBeNull()
  })
})

describe('browser with a vault', () => {
  test('the key is ciphertext and appears nowhere in the clear', async () => {
    unlock()
    installed(OPENAI.id)
    expect(await pluginSecretTier()).toBe('vault')
    await persistPluginConfig(OPENAI.id, { apiKey: KEY, model: 'gpt' })

    const slot = `${KEYCHAIN}${pluginSecretSlot(OPENAI.id, 'apiKey')}`
    expect(storage.getItem(slot)?.startsWith(CIPHER_V2)).toBe(true)
    expect(
      storage
        .getItem(`${KEYCHAIN}${PLUGIN_SECRETS_INDEX_KEY}`)
        ?.startsWith(CIPHER_V2),
    ).toBe(true)
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toBeNull()
    expect(everything()).not.toContain(KEY)
    expect(await getCredential(pluginSecretSlot(OPENAI.id, 'apiKey'))).toBe(KEY)
  })

  test('a sealed vault refuses the write and stores nothing', async () => {
    seal()
    installed(OPENAI.id)
    await expect(
      persistPluginConfig(OPENAI.id, { apiKey: KEY, model: 'gpt' }),
    ).rejects.toBeInstanceOf(VaultSealedError)
    expect(everything()).not.toContain(KEY)
    // The ledger is written after the secrets, so a refused key does not
    // leave a half-saved config behind.
    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({})
  })

  test('a sealed vault reads as locked, never as "no key"', async () => {
    unlock()
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })

    __resetPluginSecretsForTests()
    sealVault({ broadcast: false })
    await hydratePluginSecrets()
    expect(pluginSecretsLocked()).toBe(true)
    expect(getPluginSecrets(OPENAI.id)).toEqual({})

    setDek(dek, { broadcast: false, proven: true })
    await hydratePluginSecrets()
    expect(pluginSecretsLocked()).toBe(false)
    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: KEY })
  })

  test('creating a vault moves the unprotected key into it', async () => {
    noVault()
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toContain(KEY)

    unlock()
    await settlePluginSecrets()
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toBeNull()
    expect(everything()).not.toContain(KEY)
    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: KEY })
    expect(unprotectedSecretCount()).toBe(0)
  })

  test('opening the vault settles by itself and reports back', async () => {
    noVault()
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })

    let settled = 0
    const stop = startPluginSecretsSync(() => {
      settled++
    })
    unlock()
    await settlePluginSecrets()
    await Promise.resolve()
    stop()
    expect(settled).toBe(1)
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toBeNull()
  })

  test('the vault can enumerate the slots it now owns', async () => {
    unlock()
    installed(OPENAI.id)
    installed(HELIUS.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })
    await persistPluginConfig(HELIUS.id, { apiKey: 'helius-key' })
    const keys = await listIndexedKeys(getCredential)
    expect(keys).toContain(PLUGIN_SECRETS_INDEX_KEY)
    expect(keys).toContain(pluginSecretSlot(OPENAI.id, 'apiKey'))
    expect(keys).toContain(pluginSecretSlot(HELIUS.id, 'apiKey'))
  })
})

describe('keys an older build left in the ledger', () => {
  test('move to the secret store and leave the ledger', async () => {
    noVault()
    legacyLedger(OPENAI.id, { apiKey: KEY, model: 'gpt' })
    await settlePluginSecrets()

    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({ model: 'gpt' })
    expect(storage.getItem(LEDGER)).not.toContain(KEY)
    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: KEY })
  })

  test('go straight into the vault when there is one', async () => {
    unlock()
    legacyLedger(OPENAI.id, { apiKey: KEY, model: 'gpt' })
    await settlePluginSecrets()

    expect(everything()).not.toContain(KEY)
    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: KEY })
  })

  test('stay put while the vault is sealed, then move when it opens', async () => {
    seal()
    legacyLedger(OPENAI.id, { apiKey: KEY, model: 'gpt' })
    await settlePluginSecrets()
    // Nothing was lost and nothing was written outside the vault.
    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({
      apiKey: KEY,
      model: 'gpt',
    })
    expect(storage.getItem(DEVICE_SECRETS_STORAGE_KEY)).toBeNull()

    setDek(dek, { broadcast: false, proven: true })
    await settlePluginSecrets()
    expect(getLedgerEntry(OPENAI.id)?.config).toEqual({ model: 'gpt' })
    expect(everything()).not.toContain(KEY)
    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: KEY })
  })

  test('never overwrite a key this build already stored', async () => {
    noVault()
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: 'sk-newer' })
    legacyLedger(OPENAI.id, { apiKey: 'sk-stale', model: 'gpt' })
    await settlePluginSecrets()

    expect(getPluginSecrets(OPENAI.id)).toEqual({ apiKey: 'sk-newer' })
    expect(everything()).not.toContain('sk-stale')
  })
})

describe('what a plugin is activated with', () => {
  beforeEach(noVault)

  test('a config read from the ledger gets the stored key', async () => {
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY, model: 'gpt' })
    const fromLedger = getLedgerEntry(OPENAI.id)?.config ?? {}
    expect(withStoredSecrets(OPENAI.id, fromLedger)).toEqual({
      apiKey: KEY,
      model: 'gpt',
    })
  })

  test('a config from a form is taken as typed, a blank key included', async () => {
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })
    expect(withStoredSecrets(OPENAI.id, { apiKey: 'sk-typed' })).toEqual({
      apiKey: 'sk-typed',
    })
    expect(withStoredSecrets(OPENAI.id, { apiKey: '' })).toEqual({ apiKey: '' })
  })

  test('a plugin with nothing stored is handed its config untouched', () => {
    const config = { model: 'gpt' }
    expect(withStoredSecrets(OPENAI.id, config)).toBe(config)
  })
})

describe('uninstalling', () => {
  test('forgets the key in both tiers', async () => {
    noVault()
    installed(OPENAI.id)
    await persistPluginConfig(OPENAI.id, { apiKey: KEY })
    await deletePluginSecrets(OPENAI.id)
    expect(everything()).not.toContain(KEY)
    expect(getPluginSecrets(OPENAI.id)).toEqual({})

    unlock()
    await writePluginSecrets(OPENAI.id, { apiKey: KEY })
    await writePluginSecrets(HELIUS.id, { apiKey: 'helius-key' })
    await deletePluginSecrets(OPENAI.id)
    expect(
      await getCredential(pluginSecretSlot(OPENAI.id, 'apiKey')),
    ).toBeNull()
    // The neighbour is untouched.
    expect(await getCredential(pluginSecretSlot(HELIUS.id, 'apiKey'))).toBe(
      'helius-key',
    )
  })
})

/**
 * Read from source, for the same reason `trading-gate-coverage.test.ts` is:
 * each of these is one line inside a component or a client that needs half the
 * app to run, and dropping it leaves every behavioural test above green.
 */
describe('every way out is covered', () => {
  const SRC = resolve(import.meta.dir, '..', '..', '..')
  const read = (path: string) => readFileSync(resolve(SRC, path), 'utf8')

  test('no component writes a config to the ledger directly', () => {
    for (const path of [
      'components/ai/ai-connect-dialog.tsx',
      'components/ai/use-ai-connect.ts',
      'lib/ai/connect-provider.ts',
      'components/plugins/installed-plugins.tsx',
      'components/plugins/plugin-store.tsx',
      'components/plugins/market-connectors.tsx',
      'components/workspace-store/workspace-store.tsx',
    ]) {
      expect(read(path)).not.toContain('setLedgerConfig(')
    }
  })

  test('the API client strips secrets in both directions', () => {
    const api = read('lib/api.ts')
    const write = api.slice(api.indexOf('setPluginState: ('))
    expect(write.slice(0, 600)).toContain('stripSecretConfig(')
    const readStates = api.slice(api.indexOf('getPluginStates: ('))
    expect(readStates.slice(0, 400)).toContain('scrubPluginState')
  })

  test('the bulk re-upload strips them too', () => {
    const source = read('lib/sync/sync-coordinator.ts')
    const put = source.slice(source.indexOf('async putPlugin('))
    expect(put.slice(0, 700)).toContain('stripSecretConfig(')
    // It is the only way there.
    expect(source.match(/`\/api\/plugins\//g)).toHaveLength(1)
  })

  test('activation is where the stored key comes back in', () => {
    expect(read('lib/plugins/official-config.ts')).toContain(
      'withStoredSecrets(pluginId, baseConfig)',
    )
    // Boot goes through the same function for every plugin.
    const provider = read('lib/pairlens-provider.tsx')
    expect(provider).not.toContain(
      'activatePlugin(entry.pluginId, entry.config)',
    )
    expect(provider).toContain('await settlePluginSecrets()')
  })

  test('the device erase and the sync blocklists know about the store', () => {
    expect(read('lib/security/lock-reset.ts')).toContain(
      'PLUGIN_SECRETS_INDEX_KEY',
    )
    expect(read('lib/sync/sync-domains.ts')).toContain("'plugin-secrets'")
    expect(read('lib/sync/sync-channel.ts')).toContain("'plugin-secrets'")
  })
})
