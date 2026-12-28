// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { LEGACY, MODERN, answerAgent } from '../mcp'
import type { AgentMessage, AgentTools } from '../mcp'

const PREFIX = 'io.modelcontextprotocol/'

const tools: AgentTools = {
  version: '0.13.0',
  instructions: () => 'Look first.',
  list: async () => [
    { name: 'get_ticker', description: 'A price', inputSchema: {} },
  ],
  call: async (name, input) => {
    if (name === 'breaks') throw new Error('the inside of the terminal')
    if (name !== 'get_ticker') return null
    return { content: [{ type: 'text', text: JSON.stringify(input) }] }
  },
}

/** A message of today's protocol, with headers that agree with it. */
function modern(
  method: string,
  params: Record<string, unknown> = {},
  headers: Partial<AgentMessage> = {},
  meta: Record<string, unknown> = {},
): AgentMessage {
  return {
    version: MODERN,
    method,
    name: typeof params.name === 'string' ? params.name : null,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          [`${PREFIX}protocolVersion`]: MODERN,
          [`${PREFIX}clientCapabilities`]: {},
          ...meta,
        },
      },
    }),
    ...headers,
  }
}

/** One of a client from before, which names its version only after a hello. */
function legacy(
  method: string,
  params: Record<string, unknown> = {},
  version: string | null = LEGACY[0],
): AgentMessage {
  return {
    version,
    method: null,
    name: null,
    body: JSON.stringify({ jsonrpc: '2.0', id: 'a', method, params }),
  }
}

async function ask(message: AgentMessage) {
  const { status, body } = await answerAgent(message, tools)
  return { status, ...(body === null ? {} : JSON.parse(body)) }
}

describe('a client of today', () => {
  test('hears who we are and what we can do', async () => {
    const { status, id, result } = await ask(modern('server/discover'))
    expect(status).toBe(200)
    expect(id).toBe(1)
    expect(result).toMatchObject({
      resultType: 'complete',
      supportedVersions: [MODERN],
      capabilities: { tools: {} },
      instructions: 'Look first.',
      cacheScope: 'private',
      _meta: { [`${PREFIX}serverInfo`]: { name: 'pairlens' } },
    })
  })

  test('lists the tools, and says for how long', async () => {
    const { result } = await ask(modern('tools/list'))
    expect(result.tools).toHaveLength(1)
    expect(result.ttlMs).toBeGreaterThan(0)
  })

  test('calls one', async () => {
    const { result } = await ask(
      modern('tools/call', { name: 'get_ticker', arguments: { pair: 'A' } }),
    )
    expect(result).toMatchObject({
      resultType: 'complete',
      content: [{ type: 'text', text: '{"pair":"A"}' }],
    })
    expect(result.ttlMs).toBeUndefined()
  })

  test('may wrap a name in its header', async () => {
    const name = `=?base64?${btoa('get_ticker')}?=`
    const answer = await ask(
      modern('tools/call', { name: 'get_ticker' }, { name }),
    )
    expect(answer.status).toBe(200)
  })

  test.each([
    ['version', { version: '2025-11-25' }],
    ['method', { method: 'tools/list' }],
    ['name', { name: 'place_order' }],
    ['name that is no base64', { name: '=?base64?%%?=' }],
    ['missing method', { method: null }],
  ])('is refused when a header says another %s', async (_what, headers) => {
    const { status, error } = await ask(
      modern('tools/call', { name: 'get_ticker' }, headers),
    )
    expect(status).toBe(400)
    expect(error.code).toBe(-32020)
  })

  test('hears which versions there are when it brings one we lack', async () => {
    const { status, error } = await ask(
      modern(
        'tools/list',
        {},
        { version: '2030-01-01' },
        { [`${PREFIX}protocolVersion`]: '2030-01-01' },
      ),
    )
    expect(status).toBe(400)
    expect(error.code).toBe(-32022)
    expect(error.data).toEqual({
      supported: [MODERN, ...LEGACY],
      requested: '2030-01-01',
    })
  })

  test('has to say what it can do', async () => {
    const { status, error } = await ask(
      modern(
        'tools/list',
        {},
        {},
        { [`${PREFIX}clientCapabilities`]: undefined },
      ),
    )
    expect(status).toBe(400)
    expect(error.code).toBe(-32602)
  })

  test('hears 404 for a method that does not exist', async () => {
    for (const method of ['resources/list', 'initialize', 'ping']) {
      const { status, error } = await ask(modern(method))
      expect([method, status, error.code]).toEqual([method, 404, -32601])
    }
  })
})

describe('a client from before', () => {
  test('says hello, and gets the version it asked for', async () => {
    for (const version of LEGACY) {
      const { status, id, result } = await ask(
        legacy('initialize', { protocolVersion: version }, null),
      )
      expect(status).toBe(200)
      expect(id).toBe('a')
      expect(result).toMatchObject({
        protocolVersion: version,
        serverInfo: { name: 'pairlens', version: '0.13.0' },
        instructions: 'Look first.',
      })
      expect(result.resultType).toBeUndefined()
    }
  })

  test('is offered our newest when it brings one we lack', async () => {
    const { result } = await ask(
      legacy('initialize', { protocolVersion: '2024-11-05' }, null),
    )
    expect(result.protocolVersion).toBe(LEGACY[0])
  })

  test('tells us it is ready, and nobody answers that', async () => {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    })
    expect(
      await answerAgent(
        { version: LEGACY[0], method: null, name: null, body },
        tools,
      ),
    ).toEqual({ status: 202, body: null })
  })

  test('pings, lists and calls', async () => {
    expect((await ask(legacy('ping'))).result).toEqual({})
    expect((await ask(legacy('tools/list'))).result).toEqual({
      tools: await tools.list(),
    })
    const { result } = await ask(legacy('tools/call', { name: 'get_ticker' }))
    expect(result).toEqual({ content: [{ type: 'text', text: '{}' }] })
  })

  test('has no `server/discover`', async () => {
    const { status, error } = await ask(legacy('server/discover'))
    expect([status, error.code]).toEqual([200, -32601])
  })
})

test('an unknown tool is an error of the call', async () => {
  for (const message of [
    modern('tools/call', { name: 'arm_bot' }),
    legacy('tools/call', { name: 'arm_bot' }),
  ]) {
    const { status, error } = await ask(message)
    expect([status, error.code]).toEqual([200, -32602])
  }
})

test('a tool that breaks says so, and not what is inside', async () => {
  const error = console.error
  console.error = () => {}
  try {
    const { result } = await ask(modern('tools/call', { name: 'breaks' }))
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('inside of the terminal')
  } finally {
    console.error = error
  }
})

test.each([
  ['no JSON', '{', -32700],
  ['a list', '[]', -32600],
  ['no version of JSON-RPC', '{"id":1,"method":"ping"}', -32600],
  ['no method', '{"jsonrpc":"2.0","id":1}', -32600],
  ['an id that is none', '{"jsonrpc":"2.0","id":{},"method":"ping"}', -32600],
])('%s is refused without an id', async (_what, body, code) => {
  const answer = await ask({ version: null, method: null, name: null, body })
  expect(answer.status).toBe(400)
  expect(answer.error.code).toBe(code)
  expect('id' in answer).toBe(false)
})
