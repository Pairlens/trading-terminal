// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * MCP, the language an outside agent speaks. One message in, one answer out.
 *
 * No library: the server side of what we need is six methods, and the two
 * kinds of client differ in a handful of fields.
 *
 *   - Since 2026-07-28 nothing is remembered between requests. Every message
 *     names its version and its client in `_meta`, and says the same again in
 *     the headers, which have to agree with it.
 *   - Before that a client says `initialize` first. We answer, and keep nothing
 *     of it either: the token says who is asking, every time.
 *
 * Who may come in was decided before a message gets here (`agent_door.rs`).
 * What the tools do is `AgentTools`. This file reads and writes envelopes.
 */

export const MODERN = '2026-07-28'
/** Newest first. The first is what somebody with a version we lack is offered. */
export const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'] as const

const PROTOCOL_VERSION = 'io.modelcontextprotocol/protocolVersion'
const CLIENT_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities'
const SERVER_INFO = 'io.modelcontextprotocol/serverInfo'

/** What an agent may do is a switch in Settings, so nobody keeps it for long. */
const LIST_TTL_MS = 60_000

/** The words the transport took out of the headers, as they came. */
export type AgentMessage = {
  version: string | null
  method: string | null
  name: string | null
  body: string
}

export type AgentAnswer = { status: number; body: string | null }

export type AgentToolInfo = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: Record<string, unknown>
}

export type AgentContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }

export type AgentToolResult = {
  content: Array<AgentContent>
  isError?: boolean
}

/** What stands behind the protocol. */
export type AgentTools = {
  version: string
  instructions: () => string
  list: () => Promise<Array<AgentToolInfo>>
  /** Null when there is no such tool, or this agent may not use it. */
  call: (name: string, input: unknown) => Promise<AgentToolResult | null>
}

type Json = Record<string, unknown>
type Id = string | number

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const say = (status: number, body: Json): AgentAnswer => ({
  status,
  body: JSON.stringify({ jsonrpc: '2.0', ...body }),
})

const fail = (
  status: number,
  id: Id | undefined,
  code: number,
  message: string,
  data?: unknown,
): AgentAnswer =>
  say(status, {
    // A message that could not be read has no id to answer to.
    ...(id === undefined ? {} : { id }),
    error: { code, message, ...(data === undefined ? {} : { data }) },
  })

/** A header can only hold plain characters, so a name with others is wrapped. */
function headerValue(value: string): string | null {
  const wrapped = /^=\?base64\?(.*)\?=$/.exec(value)
  if (!wrapped) return value
  try {
    const bytes = Uint8Array.from(atob(wrapped[1]), (c) => c.charCodeAt(0))
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/** Where the headers and the message disagree, or null when they do not. */
function mismatch(
  message: AgentMessage,
  method: string,
  version: string,
  params: Json,
): string | null {
  if (message.version !== version) {
    return `MCP-Protocol-Version header '${message.version ?? ''}' does not match body value '${version}'`
  }
  if (message.method !== method) {
    return `Mcp-Method header '${message.method ?? ''}' does not match body value '${method}'`
  }
  if (method !== 'tools/call') return null
  const name = message.name === null ? null : headerValue(message.name)
  return name === params.name
    ? null
    : `Mcp-Name header '${message.name ?? ''}' does not match body value '${String(params.name)}'`
}

export async function answerAgent(
  message: AgentMessage,
  tools: AgentTools,
): Promise<AgentAnswer> {
  let sent: unknown
  try {
    sent = JSON.parse(message.body)
  } catch {
    return fail(400, undefined, -32700, 'Parse error')
  }
  // Several at once went out with 2025-06-18, and no client we know sends them.
  if (
    !isObject(sent) ||
    sent.jsonrpc !== '2.0' ||
    typeof sent.method !== 'string'
  ) {
    return fail(400, undefined, -32600, 'Invalid Request')
  }
  const { method } = sent
  const params = isObject(sent.params) ? sent.params : {}
  if (sent.id === undefined) return { status: 202, body: null }
  if (typeof sent.id !== 'string' && typeof sent.id !== 'number') {
    return fail(400, undefined, -32600, 'Invalid Request')
  }
  const id = sent.id

  const meta = isObject(params._meta) ? params._meta : {}
  const version = meta[PROTOCOL_VERSION]
  const modern = typeof version === 'string'
  if (modern) {
    const wrong = mismatch(message, method, version, params)
    if (wrong) return fail(400, id, -32020, `Header mismatch: ${wrong}`)
  }
  const asked = modern ? version : message.version
  const known: ReadonlyArray<string> = modern ? [MODERN] : LEGACY
  // Before `initialize` was answered there is no version to hold anybody to.
  if (asked !== null && method !== 'initialize' && !known.includes(asked)) {
    return fail(400, id, -32022, 'Unsupported protocol version', {
      supported: [MODERN, ...LEGACY],
      requested: asked,
    })
  }
  if (modern && !isObject(meta[CLIENT_CAPABILITIES])) {
    return fail(400, id, -32602, `Missing ${CLIENT_CAPABILITIES}`)
  }

  const serverInfo = {
    name: 'pairlens',
    title: 'Pairlens',
    version: tools.version,
  }
  const done = (result: Json, keep = false): AgentAnswer =>
    say(200, {
      id,
      result: modern
        ? {
            resultType: 'complete',
            ...result,
            ...(keep ? { ttlMs: LIST_TTL_MS, cacheScope: 'private' } : {}),
            _meta: { [SERVER_INFO]: serverInfo },
          }
        : result,
    })

  switch (method) {
    case 'server/discover':
      if (!modern) break
      return done(
        {
          supportedVersions: [MODERN],
          capabilities: { tools: {} },
          instructions: tools.instructions(),
        },
        true,
      )
    case 'initialize': {
      if (modern) break
      const wanted = params.protocolVersion
      return done({
        protocolVersion:
          LEGACY.find((version_) => version_ === wanted) ?? LEGACY[0],
        capabilities: { tools: {} },
        serverInfo,
        instructions: tools.instructions(),
      })
    }
    case 'ping':
      if (modern) break
      return done({})
    case 'tools/list':
      return done({ tools: await tools.list() }, true)
    case 'tools/call': {
      if (typeof params.name !== 'string') {
        return fail(modern ? 400 : 200, id, -32602, 'Name the tool to call.')
      }
      const result = await tools
        .call(params.name, params.arguments ?? {})
        .catch((err: unknown): AgentToolResult => {
          console.error(`[agents] '${params.name}' broke:`, err)
          return {
            content: [{ type: 'text', text: 'Pairlens could not do that.' }],
            isError: true,
          }
        })
      if (!result) {
        return fail(200, id, -32602, `Unknown tool: ${params.name}`)
      }
      return done(result)
    }
  }
  return fail(modern ? 404 : 200, id, -32601, `Method not found: ${method}`)
}
