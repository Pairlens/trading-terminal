// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who is let in, and what this window does with a call. The side that listens
 * on the port is Rust and has its own tests in `agent_door.rs`.
 */
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test'
import { mockIPC } from '@tauri-apps/api/mocks'

import type { DoorHost } from '../door'
import type { TestStorage } from '@/lib/security/vault/__tests__/test-globals'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

const storage: TestStorage = installBrowserGlobals()
Object.assign(window, { crypto })
const agents = await import('../connected')
const { attendDoor, newAgent, newKeyFor, takeAnotherPort, useDoorStore } =
  await import('../door')
const { AssistantSurfaceRegistry } =
  await import('@/lib/assistant-core/surface-registry')
const { isBlocked } = await import('@/lib/sync/sync-domains')

/** The shell: a port, and a token that is different every time. */
const shell = {
  taken: null as number | null,
  open: null as { port: number; agents: Array<{ id: string }> } | null,
  window: null as number | null,
  tokens: 0,
  answers: new Map<number, { status: number; body: string | null }>(),
}

const hashOf = (token: string) =>
  new Bun.CryptoHasher('sha256').update(token).digest('hex')

beforeAll(() => {
  mockIPC((command, sent) => {
    const args = sent as Record<string, any>
    switch (command) {
      case 'agent_door_token': {
        const token = `token-${++shell.tokens}`
        return { token, hash: hashOf(token) }
      }
      case 'agent_door_open': {
        const port = args.port ?? (shell.taken === 47630 ? 47631 : 47630)
        if (port === shell.taken) throw 'port_in_use'
        shell.open = { port, agents: args.agents }
        return port
      }
      case 'agent_door_close':
        shell.open = null
        return null
      case 'agent_door_attend':
        shell.window = args.news.id
        return null
      case 'agent_door_answer':
        shell.answers.set(args.id, { status: args.status, body: args.body })
        return null
      default:
        throw new Error(`The shell has no ${command}`)
    }
  })
})
const until = async (there: () => unknown) => {
  for (let i = 0; i < 200 && !there(); i++) {
    await new Promise((done) => setTimeout(done, 5))
  }
  expect(there()).toBeTruthy()
}

let index = 0
const news = (message: object) =>
  (
    window as unknown as {
      __TAURI_INTERNALS__: { runCallback: (id: number, data: object) => void }
    }
  ).__TAURI_INTERNALS__.runCallback(shell.window ?? -1, {
    index: index++,
    message,
  })

let calls = 0
/** An agent's message, and what it got back. */
async function send(agent: string, method: string, params: object = {}) {
  const id = ++calls
  news({
    kind: 'call',
    id,
    agent,
    version: '2025-11-25',
    method: null,
    name: null,
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  await until(() => shell.answers.has(id))
  const { status, body } = shell.answers.get(id)!
  return { status, result: body === null ? null : JSON.parse(body).result }
}

const started: Array<[string, boolean]> = []
const host = {
  deps: {
    pluginManager: { getPlugins: () => [], getInstalled: () => [] },
    getMarketData: () => null,
    getChart: () => null,
    getWorkbench: () => null,
    getFocus: () => ({}),
    registry: new AssistantSurfaceRegistry(),
  },
  perform: () => {},
  ready: () => Promise.resolve(true),
  onStart: (agent: { name: string }, first: boolean) =>
    void started.push([agent.name, first]),
} as unknown as DoorHost

let stop = () => {}
beforeEach(async () => {
  storage.clear()
  Object.assign(shell, { taken: null, open: null, window: null })
  started.length = 0
  index = 0
  stop = attendDoor(host, 40)
  await until(() => shell.window !== null)
})
afterEach(() => stop())

describe('the door', () => {
  test('stays shut until somebody connects an agent', async () => {
    expect(shell.open).toBeNull()
    const made = await newAgent('Claude Code', 'claude-code', ['screen'])
    expect(made?.port).toBe(47630)
    expect(shell.open?.agents).toEqual([
      { id: made!.agent.id, hash: hashOf(made!.token) } as never,
    ])
    expect(useDoorStore.getState().state).toBe('open')
  })

  test('keeps the token nowhere on this computer', async () => {
    const made = await newAgent('Codex', 'codex', [])
    expect(JSON.stringify(storage.snapshot())).not.toContain(made!.token)
    expect(JSON.stringify(storage.snapshot())).toContain(hashOf(made!.token))
  })

  test('shuts with the switch and with the last agent', async () => {
    const made = await newAgent('Codex', 'codex', [])
    agents.switchAgents(false)
    await until(() => shell.open === null)
    agents.switchAgents(true)
    await until(() => shell.open !== null)
    agents.disconnectAgent(made!.agent.id)
    await until(() => shell.open === null)
    // Undo: its program never heard that it was gone.
    agents.restoreAgent(made!.agent)
    await until(() => shell.open !== null)
    expect(shell.open?.agents[0]).toMatchObject({ hash: hashOf(made!.token) })
  })

  test('says so when another program has the port', async () => {
    const made = await newAgent('Codex', 'codex', [])
    agents.switchAgents(false)
    await until(() => shell.open === null)
    shell.taken = 47630
    agents.switchAgents(true)
    await until(() => useDoorStore.getState().state === 'taken')
    // The agent was told an address, so nobody moves without being asked.
    expect(agents.agentsSetting().port).toBe(47630)
    await takeAnotherPort()
    expect(agents.agentsSetting().port).toBe(47631)
    expect((await newKeyFor(made!.agent.id))?.port).toBe(47631)
  })

  test('opens by itself once the other program is gone', async () => {
    await newAgent('Codex', 'codex', [])
    agents.switchAgents(false)
    await until(() => shell.open === null)
    shell.taken = 47630
    agents.switchAgents(true)
    await until(() => useDoorStore.getState().state === 'taken')
    shell.taken = null
    await until(() => useDoorStore.getState().state === 'open')
    expect(shell.open?.port).toBe(47630)
  })

  test('forgets an old token when there is a new one', async () => {
    const made = await newAgent('Codex', 'codex', [])
    const again = await newKeyFor(made!.agent.id)
    expect(again?.token).not.toBe(made!.token)
    expect(shell.open?.agents).toEqual([
      { id: made!.agent.id, hash: hashOf(again!.token) } as never,
    ])
  })
})

describe('a call', () => {
  test('is answered with what this agent may do', async () => {
    const looks = await newAgent('Codex', 'codex', [])
    const asks = await newAgent('Claude Code', 'claude-code', ['orders'])
    const names = async (id: string) =>
      (await send(id, 'tools/list')).result.tools.map(
        (tool: { name: string }) => tool.name,
      )
    expect(await names(looks!.agent.id)).not.toContain('place_order')
    expect(await names(asks!.agent.id)).toContain('place_order')

    // A switch counts from the next message on.
    agents.changeAgent(asks!.agent.id, { may: ['look'] })
    expect(await names(asks!.agent.id)).not.toContain('place_order')
  })

  test('from one that was just taken off the list gets nothing', async () => {
    const made = await newAgent('Codex', 'codex', [])
    agents.disconnectAgent(made!.agent.id)
    expect(await send(made!.agent.id, 'tools/list')).toEqual({
      status: 401,
      result: null,
    })
  })

  test('says who started, once', async () => {
    const made = await newAgent('Codex', 'codex', [])
    await send(made!.agent.id, 'ping')
    await send(made!.agent.id, 'ping')
    expect(started).toEqual([['Codex', true]])
    agents.noteUse(made!.agent.id, Date.now() - 60 * 60_000)
    await send(made!.agent.id, 'ping')
    expect(started).toEqual([
      ['Codex', true],
      ['Codex', false],
    ])
  })
})

test('a list somebody wrote by hand lets nobody in by accident', () => {
  storage.setItem(
    'pairlens:agents',
    JSON.stringify({
      on: true,
      port: 'x',
      agents: [
        { id: 'a', hash: 'short' },
        {
          id: 'b',
          hash: '0'.repeat(64),
          may: ['orders', 'everything'],
          alone: [{ mode: 'live', lasts: 'always' }, 'everything'],
        },
        null,
      ],
    }),
  )
  expect(agents.agentsSetting()).toEqual({
    on: true,
    port: null,
    agents: [
      {
        id: 'b',
        name: 'b',
        app: 'other',
        hash: '0'.repeat(64),
        may: ['look', 'orders'],
        alone: [],
        since: 0,
      },
    ],
  })
})

test('agents stay on this computer', () => {
  expect(isBlocked('agents')).toBe(true)
  expect(isBlocked('agents.used')).toBe(true)
})
