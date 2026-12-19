// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeAll, describe, expect, test } from 'bun:test'

import {
  ChatGptSignInError,
  authorizeUrl,
  exchangeCode,
  readCallback,
  refreshTokens,
  revokeSession,
  verifyIdToken,
} from '../chatgpt-oauth'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

async function reasonOf(work: Promise<unknown> | (() => unknown)) {
  try {
    await (typeof work === 'function' ? work() : work)
  } catch (err) {
    return err instanceof ChatGptSignInError ? err.reason : `other: ${err}`
  }
  return 'no error'
}

const request = {
  clientId: null,
  hostId: 'urn:uuid:host',
  redirectUri: 'http://127.0.0.1:5000/auth/callback',
  state: 'the-state',
  nonce: 'the-nonce',
  challenge: 'the-challenge',
}

describe('authorizeUrl', () => {
  test('a first sign-in registers, a return uses the issued id', () => {
    const first = new URL(authorizeUrl(request))
    expect(first.origin + first.pathname).toBe(
      'https://auth.openai.com/api/accounts/authorize',
    )
    const params = first.searchParams
    expect(params.get('client_id')).toBe('dynamic_agent_client')
    expect(params.get('agent_name_hint')).toBe('Pairlens')
    expect(params.get('ext_agent_host_id')).toBe('urn:uuid:host')
    expect(params.get('code_challenge_method')).toBe('S256')
    expect(params.get('scope')?.split(' ')).toContain(
      'chatgpt.tokens.use.direct',
    )
    expect(params.has('prompt')).toBe(false)

    const again = new URL(
      authorizeUrl({ ...request, clientId: 'oaiapp_1', reconsent: true }),
    ).searchParams
    expect(again.get('client_id')).toBe('oaiapp_1')
    expect(again.has('agent_name_hint')).toBe(false)
    expect(again.get('prompt')).toBe('consent')
  })
})

describe('readCallback', () => {
  const first = { state: 's', clientId: null }
  const again = { state: 's', clientId: 'oaiapp_1' }

  test('takes the issued id, and keeps the known one when it is left out', () => {
    expect(readCallback('code=c&state=s&client_id=oaiapp_9', first)).toEqual({
      code: 'c',
      clientId: 'oaiapp_9',
    })
    expect(readCallback('code=c&state=s', again).clientId).toBe('oaiapp_1')
  })

  test('refuses a wrong state, a missing id, another id and a repeat', async () => {
    const reason = (query: string, expected: typeof first | typeof again) =>
      reasonOf(() => readCallback(query, expected))
    expect(await reason('code=c&state=x&client_id=a', first)).toBe('failed')
    expect(await reason('code=c&state=s', first)).toBe('failed')
    expect(
      await reason('code=c&state=s&client_id=dynamic_agent_client', first),
    ).toBe('failed')
    expect(await reason('code=c&state=s&client_id=oaiapp_2', again)).toBe(
      'different-account',
    )
    expect(await reason('code=c&code=d&state=s&client_id=a', first)).toBe(
      'failed',
    )
  })

  test('a no from the user is told apart, but only with the right state', async () => {
    expect(
      await reasonOf(() => readCallback('error=access_denied&state=s', first)),
    ).toBe('declined')
    expect(
      await reasonOf(() => readCallback('error=access_denied&state=x', first)),
    ).toBe('failed')
  })
})

describe('tokens', () => {
  test('the exchange is a form with the issued id and the same address', async () => {
    let form = new URLSearchParams()
    const tokens = await exchangeCode(
      {
        clientId: 'oaiapp_1',
        code: 'c',
        verifier: 'v',
        redirectUri: request.redirectUri,
      },
      async (_url, init) => {
        form = new URLSearchParams(String(init?.body))
        return json({
          access_token: 'a',
          refresh_token: 'r',
          id_token: 'i',
          token_type: 'Bearer',
          expires_in: 3600,
          scope: 'openid chatgpt.tokens.use.direct',
        })
      },
    )
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'authorization_code',
      client_id: 'oaiapp_1',
      code: 'c',
      code_verifier: 'v',
      redirect_uri: request.redirectUri,
      resource: 'https://api.openai.com/v1',
    })
    expect(tokens.scopes).toContain('chatgpt.tokens.use.direct')
    expect(tokens.expiresAt).toBeGreaterThan(Date.now() + 3_500_000)
  })

  test("only OpenAI's own word ends a session", async () => {
    const refresh = (answer: () => Promise<Response>) =>
      reasonOf(refreshTokens({ clientId: 'c', refreshToken: 'r' }, answer))
    expect(
      await refresh(async () => json({ error: 'invalid_grant' }, 400)),
    ).toBe('signed-out')
    expect(
      await refresh(async () =>
        json({ error: { code: 'refresh_token_reused' } }, 401),
      ),
    ).toBe('signed-out')
    expect(await refresh(async () => json({}, 502))).toBe('network')
    expect(
      await refresh(async () => json({ error: 'invalid_client' }, 401)),
    ).toBe('failed')
    expect(
      await refresh(async () => {
        throw new TypeError('Load failed')
      }),
    ).toBe('network')
  })

  test('revoking retries an outage and reports what was never confirmed', async () => {
    const session = { clientId: 'c', refreshToken: 'r' }
    const wait = async () => {}
    let calls = 0
    const flaky = async () =>
      new Response(null, { status: ++calls < 3 ? 503 : 200 })
    expect(await revokeSession(session, flaky, wait)).toBe(true)
    expect(calls).toBe(3)
    const down = async () => {
      throw new TypeError('offline')
    }
    expect(await revokeSession(session, down, wait)).toBe(false)
  })
})

describe('verifyIdToken', () => {
  let pair: CryptoKeyPair
  let keys: () => Promise<Response>
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
  const now = 1_800_000_000_000
  const good = {
    iss: 'https://auth.openai.com',
    aud: 'oaiapp_1',
    exp: now / 1000 + 600,
    nonce: 'n',
    sub: 'user-1',
    email: 'someone@example.com',
  }
  const encode = (value: Uint8Array | string) =>
    Buffer.from(value).toString('base64url')

  async function sign(
    claims: Record<string, unknown>,
    header: Record<string, unknown> = { alg: 'RS256', kid: 'k1' },
  ): Promise<string> {
    const body = `${encode(JSON.stringify(header))}.${encode(JSON.stringify(claims))}`
    const signature = await crypto.subtle.sign(
      algorithm,
      pair.privateKey,
      new TextEncoder().encode(body),
    )
    return `${body}.${encode(new Uint8Array(signature))}`
  }
  const verify = (token: string | null) =>
    verifyIdToken(token, { clientId: 'oaiapp_1', nonce: 'n', now }, keys)

  beforeAll(async () => {
    pair = await crypto.subtle.generateKey(
      {
        ...algorithm,
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      true,
      ['sign', 'verify'],
    )
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
    keys = async () => json({ keys: [{ ...jwk, kid: 'k1', use: 'sig' }] })
  })

  test('a genuine token says who signed in', async () => {
    expect(await verify(await sign(good))).toEqual({
      subject: 'user-1',
      email: 'someone@example.com',
    })
  })

  test('every claim that does not add up is refused', async () => {
    for (const change of [
      { iss: 'https://example.com' },
      { aud: 'oaiapp_2' },
      { aud: ['oaiapp_1', 'other'] },
      { exp: now / 1000 - 600 },
      { nonce: 'another' },
      { sub: '' },
    ]) {
      expect(await reasonOf(verify(await sign({ ...good, ...change })))).toBe(
        'failed',
      )
    }
  })

  test('a changed body, another algorithm and an unknown key are refused', async () => {
    const [header, , signature] = (await sign(good)).split('.')
    const forged = encode(JSON.stringify({ ...good, sub: 'someone-else' }))
    expect(await reasonOf(verify(`${header}.${forged}.${signature}`))).toBe(
      'failed',
    )
    const none = encode(JSON.stringify({ alg: 'none' }))
    expect(
      await reasonOf(verify(`${none}.${encode(JSON.stringify(good))}.`)),
    ).toBe('failed')
    expect(
      await reasonOf(verify(await sign(good, { alg: 'RS256', kid: 'k2' }))),
    ).toBe('failed')
    expect(await reasonOf(verify(null))).toBe('failed')
  })
})
