// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * This window's side of the door agents come in by. The other side listens on
 * the port and decides who may come in: `agent_door.rs`.
 *
 * Every window of the terminal opens it and answers at it. An agent is handed
 * to the one used last, because that is the one somebody is looking at.
 */
import { create } from 'zustand'

import { answerAgent } from './mcp'
import {
  agentsSetting,
  changeAgent,
  connectAgent,
  connectedAgent,
  disconnectAgent,
  noteUse,
  onAgentsChange,
  rememberPort,
  usedAt,
} from './connected'
import { shareAgentOrders } from './orders'
import { agentInstructions, callAgentTool, listAgentTools } from './tools'
import type { AgentAnswer } from './mcp'
import type { AgentApp, AgentsSetting, ConnectedAgent } from './connected'
import type { AgentHost } from './tools'
import type { Permit } from './permits'
import { track } from '@/lib/analytics-events'
import { getAppVersion } from '@/lib/app-version'

type News =
  | {
      kind: 'call'
      id: number
      agent: string
      version: string | null
      method: string | null
      name: string | null
      body: string
    }
  | { kind: 'gone'; id: number }

/** `taken`: another program has the port the agents were told. */
export type DoorState = 'closed' | 'open' | 'taken' | 'broken'

export const useDoorStore = create<{ state: DoorState }>(() => ({
  state: 'closed',
}))

async function invoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const core = await import('@tauri-apps/api/core')
  return core.invoke<T>(command, args)
}

async function apply({ on, port, agents }: AgentsSetting): Promise<void> {
  if (!on || agents.length === 0) {
    await invoke('agent_door_close')
    useDoorStore.setState({ state: 'closed' })
    return
  }
  try {
    const opened = await invoke<number>('agent_door_open', {
      port,
      agents: agents.map(({ id, hash }) => ({ id, hash })),
    })
    useDoorStore.setState({ state: 'open' })
    if (opened !== port) rememberPort(opened)
  } catch (err) {
    console.error('[agents] The door did not open:', err)
    useDoorStore.setState({ state: err === 'port_in_use' ? 'taken' : 'broken' })
  }
}

/** One after the other, or the last change could be overtaken by the first. */
let applying: Promise<void> = Promise.resolve()

function applyNow(): Promise<void> {
  applying = applying
    .then(() => apply(agentsSetting()))
    .catch((err: unknown) => {
      console.error('[agents] The door did not listen:', err)
      useDoorStore.setState({ state: 'broken' })
    })
  return applying
}

export type AgentKey = { agent: ConnectedAgent; token: string; port: number }

const makeToken = () =>
  invoke<{ token: string; hash: string }>('agent_door_token')

async function withKey(
  agent: ConnectedAgent,
  token: string,
): Promise<AgentKey | null> {
  await applyNow()
  const { port } = agentsSetting()
  return port === null ? null : { agent, token, port }
}

/** The token is in the answer and nowhere else. Null when nothing listens. */
export async function newAgent(
  name: string,
  app: AgentApp,
  may: ReadonlyArray<Permit>,
): Promise<AgentKey | null> {
  const { token, hash } = await makeToken()
  const agent = connectAgent({ name, app, hash }, may)
  const key = await withKey(agent, token)
  if (key) track('agent_connected', { app, may: agent.may.join(',') })
  // Nobody was given this token, so nobody can come in with it.
  else disconnectAgent(agent.id)
  return key
}

/** A new token for one that is connected. The old one stops working. */
export async function newKeyFor(id: string): Promise<AgentKey | null> {
  const { token, hash } = await makeToken()
  changeAgent(id, { hash })
  const agent = connectedAgent(id)
  return agent ? withKey(agent, token) : null
}

/** For when another program has the port. The agents have to be told. */
export function takeAnotherPort(): Promise<void> {
  rememberPort(null)
  return applyNow()
}

// ── Answering ────────────────────────────────────────────────────────

export type DoorHost = AgentHost & {
  /** False when the plugins did not come up in time. */
  ready: () => Promise<boolean>
  /** It asked for something, after a while of nothing or for the first time. */
  onStart: (agent: ConnectedAgent, first: boolean) => void
}

/** This long without a call, and the next one is a new visit. */
const QUIET_MS = 10 * 60_000
const NOTE_EVERY_MS = 30_000
const TRY_AGAIN_MS = 10_000

function seen(agent: ConnectedAgent, host: DoorHost): void {
  const now = Date.now()
  const before = usedAt()[agent.id]
  if (before !== undefined && now - before < NOTE_EVERY_MS) return
  noteUse(agent.id, now)
  if (before !== undefined && now - before < QUIET_MS) return
  track('agent_started', { app: agent.app, first: before === undefined })
  host.onStart(agent, before === undefined)
}

async function answer(
  call: Extract<News, { kind: 'call' }>,
  host: DoorHost,
  signal: AbortSignal,
): Promise<AgentAnswer> {
  const agent = connectedAgent(call.agent)
  // Taken off the list while this was on its way.
  if (!agent) return { status: 401, body: null }
  seen(agent, host)
  return answerAgent(call, {
    version: await getAppVersion(),
    instructions: () => agentInstructions(agent.may),
    list: () => listAgentTools(agent, host),
    call: async (name, input) => {
      if (!(await host.ready())) {
        return {
          content: [
            {
              type: 'text',
              text: 'Pairlens is still starting. Try again in a few seconds.',
            },
          ],
          isError: true,
        }
      }
      return callAgentTool(agent, name, input, host, signal)
    },
  })
}

/** From here on this window answers. Returns how to stop. */
export function attendDoor(
  host: DoorHost,
  tryAgainMs = TRY_AGAIN_MS,
): () => void {
  const working = new Map<number, AbortController>()
  let over = false

  const hear = (news: News) => {
    if (news.kind === 'gone') {
      working.get(news.id)?.abort()
      return
    }
    const { id } = news
    const control = new AbortController()
    working.set(id, control)
    void answer(news, host, control.signal)
      .catch((err: unknown): AgentAnswer => {
        console.error('[agents] A message went unanswered:', err)
        return { status: 500, body: null }
      })
      .then(({ status, body }) =>
        invoke('agent_door_answer', { id, status, body }),
      )
      .finally(() => working.delete(id))
  }

  const stopListening = onAgentsChange(() => void applyNow())
  // The program that has the port may be gone by now, and it is often this one
  // on its way out.
  const again = setInterval(() => {
    if (useDoorStore.getState().state === 'taken') void applyNow()
  }, tryAgainMs)
  const stopSharing = shareAgentOrders()
  const attend = async () => {
    const { Channel } = await import('@tauri-apps/api/core')
    if (over) return
    const news = new Channel<News>()
    news.onmessage = hear
    await invoke('agent_door_attend', { news })
    await applyNow()
  }
  attend().catch((err: unknown) => {
    console.error('[agents] This window cannot answer:', err)
    useDoorStore.setState({ state: 'broken' })
  })

  return () => {
    over = true
    clearInterval(again)
    stopListening()
    stopSharing()
    for (const control of working.values()) control.abort()
  }
}
