// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The stored ChatGPT sign-in, against the real secret store and vault crypto.
 *
 * A refresh token works once, so the expensive mistakes are all about order:
 * spending one twice, losing the replacement, or taking an outage for the end
 * of a session. Each would sign a user out for no reason they could see.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { chatgptInferenceManifest } from '@pairlens/plugins/chatgpt-inference'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'

const storage = installBrowserGlobals()

const {
  __resetChatGptSessionForTests,
  adoptTokens,
  chatGptAccessToken,
  chatGptHostId,
  endChatGptSession,
  parseSession,
  readRegistration,
  saveRegistration,
} = await import('../chatgpt-session')
const { CHATGPT_PLUGIN_ID } = await import('../provider-catalog')
const { buildActivationConfig } = await import('@/lib/plugins/official-config')
const { registerSecretFields, __resetSecretFieldsForTests, pluginSecretSlot } =
  await import('@/lib/plugins/plugin-secret-fields')
const {
  __resetPluginSecretsForTests,
  getPluginSecrets,
  persistPluginConfig,
  writePluginSecrets,
} = await import('@/lib/plugins/plugin-secrets')
const { upsertLedgerEntry, getLedgerEntry } =
  await import('@/lib/plugins/plugin-ledger')
const { getCredential } = await import('@/lib/keychain')
const { generateRawDek, importDek, randomBytes, toBase64 } =
  await import('../../security/vault/vault-crypto')
const { __resetVaultSessionForTests, setDek, setVaultRecord } =
  await import('../../security/vault/vault-session')

const session = {
  clientId: 'oaiapp_1',
  subject: 'user-1',
  email: 'someone@example.com',
  refreshToken: 'refresh-1',
}
const realFetch = globalThis.fetch
let forms: Array<Record<string, string>> = []

function openAiAnswers(
  answer: (form: Record<string, string>, call: number) => Response,
): void {
  forms = []
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const form = Object.fromEntries(new URLSearchParams(String(init?.body)))
    forms.push(form)
    return answer(form, forms.length)
  }) as typeof fetch
}
const rotated = (call: number) =>
  new Response(
    JSON.stringify({
      access_token: `access-${call}`,
      refresh_token: `refresh-${call + 1}`,
      token_type: 'Bearer',
      expires_in: 3600,
    }),
  )
const stored = async () =>
  parseSession(
    await getCredential(pluginSecretSlot(CHATGPT_PLUGIN_ID, 'session')),
  )

beforeEach(async () => {
  storage.clear()
  __resetVaultSessionForTests()
  __resetPluginSecretsForTests()
  __resetSecretFieldsForTests()
  __resetChatGptSessionForTests()
  registerSecretFields(chatgptInferenceManifest)
  setVaultRecord(
    {
      v: 1,
      state: 'ready',
      revision: 1,
      prfSalt: toBase64(randomBytes(32)),
      webauthnUserId: toBase64(randomBytes(32)),
      createdAt: 1,
      protectors: [
        {
          id: 'p1',
          type: 'password',
          createdAt: 1,
          label: 'Password',
          kdf: 'PBKDF2-SHA256',
          iterations: 1_000,
          salt: 'c2FsdA==',
          iv: 'aXY=',
          wrapped: 'dw==',
        },
      ],
    },
    { broadcast: false },
  )
  setDek(await importDek(generateRawDek()), { broadcast: false, proven: true })
  upsertLedgerEntry({
    pluginId: CHATGPT_PLUGIN_ID,
    source: 'bootstrap',
    version: '0.1.0',
    config: { model: 'a' },
  })
  await writePluginSecrets(CHATGPT_PLUGIN_ID, {
    session: JSON.stringify(session),
  })
})
afterEach(() => {
  globalThis.fetch = realFetch
})

describe('the access token', () => {
  test('many callers at once spend the refresh token once', async () => {
    openAiAnswers((_form, call) => rotated(call))
    const tokens = await Promise.all([
      chatGptAccessToken(),
      chatGptAccessToken(),
      chatGptAccessToken({ force: true }),
    ])
    expect(tokens).toEqual(['access-1', 'access-1', 'access-1'])
    expect(forms).toHaveLength(1)
    expect(forms[0]).toMatchObject({
      grant_type: 'refresh_token',
      client_id: 'oaiapp_1',
      refresh_token: 'refresh-1',
    })
    // The replacement is what is stored, with the account it belongs to.
    expect(await stored()).toEqual({ ...session, refreshToken: 'refresh-2' })
  })

  test('a fresh one is reused, and force replaces it', async () => {
    openAiAnswers((_form, call) => rotated(call))
    await chatGptAccessToken()
    await chatGptAccessToken()
    expect(forms).toHaveLength(1)
    expect(await chatGptAccessToken({ force: true })).toBe('access-2')
    expect(forms[1]['refresh_token']).toBe('refresh-2')
  })

  test('an outage keeps the session, and the next try works', async () => {
    openAiAnswers((_form, call) =>
      call === 1 ? new Response('', { status: 502 }) : rotated(call),
    )
    await expect(chatGptAccessToken()).rejects.toThrow()
    expect(await stored()).toEqual(session)
    expect(await chatGptAccessToken()).toBe('access-2')
  })

  test("OpenAI's refusal ends it, with a message the assistant can read", async () => {
    openAiAnswers(
      () =>
        new Response(JSON.stringify({ error: 'invalid_grant' }), {
          status: 400,
        }),
    )
    await expect(chatGptAccessToken()).rejects.toThrow(/^chatgpt_signed_out/)
    expect(await stored()).toBeNull()
  })
})

describe('what is kept', () => {
  test('signing out revokes, forgets the session and keeps the registration', async () => {
    const host = chatGptHostId()
    saveRegistration({ clientId: 'oaiapp_1', subject: 'user-1' })
    openAiAnswers(() => new Response(null, { status: 200 }))
    expect(await endChatGptSession()).toBe(true)
    expect(forms[0]).toMatchObject({
      token: 'refresh-1',
      token_type_hint: 'refresh_token',
      client_id: 'oaiapp_1',
    })
    expect(await stored()).toBeNull()
    expect(readRegistration()).toEqual({
      clientId: 'oaiapp_1',
      subject: 'user-1',
    })
    expect(chatGptHostId()).toBe(host)
  })

  test('choosing another model does not sign anyone out', async () => {
    await persistPluginConfig(CHATGPT_PLUGIN_ID, { model: 'b' })
    expect(await stored()).toEqual(session)
    expect(getLedgerEntry(CHATGPT_PLUGIN_ID)?.config).toEqual({ model: 'b' })
  })

  test('no token, and no email, is ever readable in localStorage', async () => {
    openAiAnswers((_form, call) => rotated(call))
    await chatGptAccessToken()
    saveRegistration({ clientId: 'oaiapp_1', subject: 'user-1' })
    const everything = JSON.stringify(storage.snapshot())
    expect(everything).not.toContain('refresh-')
    expect(everything).not.toContain('access-')
    expect(everything).not.toContain('someone@example.com')
  })
})

describe('what the plugin is given', () => {
  test('a token source, never the session', () => {
    const config = buildActivationConfig(CHATGPT_PLUGIN_ID, { model: 'a' })
    expect(config['model']).toBe('a')
    expect(config).not.toHaveProperty('session')
    expect(typeof config['accessToken']).toBe('function')
    expect(JSON.stringify(config)).not.toContain('refresh-1')
  })

  test('nothing when signed out, so it cannot start', async () => {
    await writePluginSecrets(CHATGPT_PLUGIN_ID, { session: null })
    expect(getPluginSecrets(CHATGPT_PLUGIN_ID)).toEqual({})
    expect(buildActivationConfig(CHATGPT_PLUGIN_ID, {})).not.toHaveProperty(
      'accessToken',
    )
    adoptTokens(null)
  })
})
