// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Several browsers and one server, for the tests of the sync. */
import { afterAll } from 'bun:test'

import type { AccountFetch } from '../account-copy'

/** One browser: a storage of its own. */
export class Device {
  data = new Map<string, string>()
  /** How many characters fit, for a device without room. */
  room = Infinity

  read(key: string): unknown {
    const raw = this.data.get(`pairlens:${key}`)
    return raw === undefined ? undefined : JSON.parse(raw)
  }
  write(key: string, value: unknown): void {
    this.data.set(`pairlens:${key}`, JSON.stringify(value))
  }
}

/** Call it before importing what reads storage. Returns how to change device. */
export function pretendDevices(): (device: Device) => void {
  let device = new Device()
  const previousStorage = globalThis.localStorage as Storage | undefined
  globalThis.localStorage = {
    getItem: (key) => device.data.get(key) ?? null,
    setItem: (key, value) => {
      if (value.length > device.room) throw new Error('QuotaExceededError')
      device.data.set(key, value)
    },
    removeItem: (key) => void device.data.delete(key),
    clear: () => device.data.clear(),
    key: (index) => [...device.data.keys()][index] ?? null,
    get length() {
      return device.data.size
    },
  }
  afterAll(() => {
    if (previousStorage) globalThis.localStorage = previousStorage
  })
  return (next) => {
    device = next
  }
}

/** What a jsonb column gives back: the same, with its fields in its order. */
function asStored(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(asStored)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
      .map(([field, inside]) => [field, asStored(inside)]),
  )
}

type Row = Record<string, unknown>

export class Server {
  boards = new Map<string, { panels: unknown; updatedAt: number }>()
  charts = new Map<string, Row>()
  workflows: Array<Row> = []
  rules: Array<Row> = []
  bindings: Array<Row> = []
  puts = 0
  /** Whether it can be reached to write. */
  takesWrites = true

  fetch: AccountFetch = (path, init) => {
    const url = new URL(path, 'https://server.test')
    const isPut = init.method === 'PUT'
    if (isPut && !this.takesWrites) {
      return Promise.resolve(new Response('', { status: 503 }))
    }
    if (isPut) this.puts += 1
    const body = isPut ? (asStored(JSON.parse(String(init.body))) as Row) : {}
    return Promise.resolve(this.answer(url, isPut ? body : null))
  }

  private answer(url: URL, body: Row | null): Response {
    if (url.pathname === '/api/user/chart-state') {
      if (body) this.charts.set(String(body.pairKey), body)
      const row = this.charts.get(url.searchParams.get('pairKey') ?? '')
      return Response.json(
        row ?? { drawings: [], indicators: [], settings: {} },
      )
    }
    if (url.pathname === '/api/workflows/bulk') {
      if (body) this.workflows = body.workflows as Array<Row>
      return Response.json({ workflows: this.workflows })
    }
    if (url.pathname === '/api/notifications/sync') {
      if (body) {
        this.rules = body.rules as Array<Row>
        // One that watches for an alert that is not there is not kept.
        this.bindings = (body.bindings as Array<Row>).filter(({ ruleId }) =>
          this.rules.some(({ id }) => id === ruleId),
        )
      }
      return Response.json({ rules: this.rules, bindings: this.bindings })
    }
    const id = url.pathname.replace('/api/user/workspace/', '')
    if (body)
      this.boards.set(id, { panels: body.panels, updatedAt: Date.now() })
    const row = this.boards.get(id)
    return row ? Response.json(row) : new Response('', { status: 404 })
  }
}
