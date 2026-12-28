// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The AI agents somebody connected on this computer.
 *
 * Kept on the device and never synced: which programs may come in here is a
 * question about this computer. A token is not kept at all, only its SHA-256,
 * so nothing in this list lets anybody in.
 */
import { FIRST_PERMITS, readPermits } from './permits'
import type { Permit } from './permits'
import type { OkFor, StandingOk } from '@/lib/orders/standing-ok'
import { readOks, withOk, withoutOk } from '@/lib/orders/standing-ok'
import { createSyncedSetting } from '@/lib/settings/synced-setting'

export const AGENT_APPS = [
  'claude-code',
  'codex',
  'grok-build',
  'other',
] as const
export type AgentApp = (typeof AGENT_APPS)[number]

export type ConnectedAgent = {
  id: string
  name: string
  app: AgentApp
  /** SHA-256 of its token. The token itself was shown once and is gone. */
  hash: string
  may: Array<Permit>
  /** Which orders it places without a tap, for as long as somebody said. */
  alone: Array<StandingOk>
  since: number
}

export type AgentsSetting = {
  on: boolean
  /** The port the agents were told. Null until the first one is connected. */
  port: number | null
  agents: Array<ConnectedAgent>
}

const NOBODY: AgentsSetting = { on: true, port: null, agents: [] }

const stored = createSyncedSetting<unknown>('agents', NOBODY)
/** When each one last asked for something. Apart, because it changes all day. */
const lastUsed = createSyncedSetting<unknown>('agents.used', {})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readAgent(value: unknown): ConnectedAgent | null {
  if (!isRecord(value)) return null
  const { id, name, app, hash, may, alone, since } = value
  if (typeof id !== 'string' || typeof hash !== 'string') return null
  if (!/^[0-9a-f]{64}$/.test(hash)) return null
  return {
    id,
    name: typeof name === 'string' ? name : id,
    app: AGENT_APPS.find((known) => known === app) ?? 'other',
    hash,
    may: readPermits(may),
    alone: readOks(alone),
    since: typeof since === 'number' ? since : 0,
  }
}

function read(value: unknown): AgentsSetting {
  if (!isRecord(value)) return NOBODY
  const { on, port, agents } = value
  return {
    on: on !== false,
    port: typeof port === 'number' ? port : null,
    agents: (Array.isArray(agents) ? agents : [])
      .map(readAgent)
      .filter((agent) => agent !== null),
  }
}

export const agentsSetting = (): AgentsSetting => read(stored.get())

export const connectedAgent = (id: string): ConnectedAgent | undefined =>
  agentsSetting().agents.find((agent) => agent.id === id)

export function onAgentsChange(
  listener: (setting: AgentsSetting) => void,
): () => void {
  return stored.subscribe((value) => listener(read(value)))
}

/** Reads first: another window may have changed it since this one looked. */
function change(edit: (now: AgentsSetting) => AgentsSetting): void {
  stored.set(edit(agentsSetting()))
}

export const switchAgents = (on: boolean): void =>
  change((now) => ({ ...now, on }))

export const rememberPort = (port: number | null): void =>
  change((now) => ({ ...now, port }))

export function connectAgent(
  agent: Pick<ConnectedAgent, 'name' | 'app' | 'hash'>,
  may: ReadonlyArray<Permit> = FIRST_PERMITS,
): ConnectedAgent {
  const connected: ConnectedAgent = {
    ...agent,
    id: crypto.randomUUID(),
    may: readPermits(may),
    alone: [],
    since: Date.now(),
  }
  change((now) => ({
    ...now,
    // Connecting one says they want them in.
    on: true,
    agents: [...now.agents, connected],
  }))
  return connected
}

const edit = (
  id: string,
  how: (agent: ConnectedAgent) => Partial<ConnectedAgent>,
): void =>
  change((now) => ({
    ...now,
    agents: now.agents.map((agent) =>
      agent.id === id ? { ...agent, ...how(agent) } : agent,
    ),
  }))

export const changeAgent = (
  id: string,
  to: Partial<Pick<ConnectedAgent, 'name' | 'hash' | 'may'>>,
): void => edit(id, () => to)

export const letTradeAlone = (id: string, ok: StandingOk): void =>
  edit(id, ({ alone }) => ({ alone: withOk(alone, ok) }))

export const askAgain = (id: string, about: OkFor): void =>
  edit(id, ({ alone }) => ({ alone: withoutOk(alone, about) }))

/** Everything it was allowed, at once. */
export const askAgainAlways = (id: string): void =>
  edit(id, () => ({ alone: [] }))

export function disconnectAgent(id: string): void {
  change((now) => ({
    ...now,
    agents: now.agents.filter((agent) => agent.id !== id),
  }))
  const { [id]: _gone, ...rest } = usedAt()
  lastUsed.set(rest)
}

/** The way it was, token and all: its program never heard it was gone. */
export const restoreAgent = (agent: ConnectedAgent): void =>
  change((now) => ({
    ...now,
    agents: [...now.agents.filter((it) => it.id !== agent.id), agent].sort(
      (a, b) => a.since - b.since,
    ),
  }))

function readUsed(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number',
    ),
  )
}

export const usedAt = (): Record<string, number> => readUsed(lastUsed.get())

export function noteUse(id: string, at = Date.now()): void {
  lastUsed.set({ ...usedAt(), [id]: at })
}

export function onUse(
  listener: (used: Record<string, number>) => void,
): () => void {
  return lastUsed.subscribe((value) => listener(readUsed(value)))
}
