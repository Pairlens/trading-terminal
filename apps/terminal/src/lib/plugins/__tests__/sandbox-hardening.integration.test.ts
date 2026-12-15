// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The hardened sandbox load (community plugins) and the remote UI channel,
 * against a REAL worker running sandbox-worker.ts.
 *
 * - Hardened: every string-to-code path throws, so code fetched from an
 *   allowed host cannot be run, and the loader still imports the module.
 * - Consented hosts narrow the declared allowlist.
 * - The WebSocket guard cannot be stepped around through the prototype.
 * - A plugin built with @pairlens/plugin-ui (bundled the way the registry
 *   bundles a community plugin) mounts under the hardened load, streams
 *   records the host tree accepts, runs callbacks, and sends intents.
 */
import { describe, expect, test } from 'bun:test'

import { RemoteTree } from '../remote-ui/remote-tree'
import type { RemoteElementNode, RemoteNode } from '../remote-ui/remote-tree'

const WORKER_URL = new URL('../sandbox/sandbox-worker.ts', import.meta.url)
const FIXTURE = new URL('./fixtures/remote-ui-plugin.ts', import.meta.url)
  .pathname

type Msg = Record<string, unknown> & { type: string }

function spawn() {
  const worker = new Worker(WORKER_URL, { type: 'module' })
  const inbox: Array<Msg> = []
  const waiters: Array<{
    match: (m: Msg) => boolean
    resolve: (m: Msg) => void
  }> = []
  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data as Msg
    inbox.push(msg)
    for (const w of [...waiters]) {
      if (w.match(msg)) {
        waiters.splice(waiters.indexOf(w), 1)
        w.resolve(msg)
      }
    }
  }
  const next = (match: (m: Msg) => boolean, timeoutMs = 4000) =>
    new Promise<Msg>((resolve, reject) => {
      const found = inbox.find(match)
      if (found) {
        inbox.splice(inbox.indexOf(found), 1)
        resolve(found)
        return
      }
      const timer = setTimeout(
        () => reject(new Error('timed out waiting for worker message')),
        timeoutMs,
      )
      waiters.push({
        match,
        resolve: (m) => {
          clearTimeout(timer)
          inbox.splice(inbox.indexOf(m), 1)
          resolve(m)
        },
      })
    })
  let callId = 1
  return {
    worker,
    inbox,
    next,
    post: (m: Record<string, unknown>) => worker.postMessage(m),
    load: async (moduleText: string, policy?: Record<string, unknown>) => {
      worker.postMessage({ type: 'load', moduleText, policy })
      const m = await next(
        (x) => x.type === 'loaded' || x.type === 'load-error',
      )
      if (m.type === 'load-error') throw new Error(String(m.error))
      return m
    },
    execute: async (action: string) => {
      const id = callId++
      worker.postMessage({
        type: 'execute',
        id,
        params: { capability: 'x', params: { action }, context: {} },
      })
      const m = await next((x) => x.type === 'result' && x.id === id)
      return m.value as {
        threw: boolean
        name?: string
        message?: string
        value?: unknown
      }
    },
    terminate: () => worker.terminate(),
  }
}

const probePlugin = (hosts: Array<string>) => `
export const manifest = {
  id: 'probe', name: 'Probe', version: '1.0.0', author: 'test',
  description: 'probe', capabilities: [], config: {},
  network: { hosts: ${JSON.stringify(hosts)} },
}
async function probe(fn) {
  try { const value = await fn(); return { threw: false, value } }
  catch (err) { return { threw: true, name: err && err.name, message: String(err && err.message).slice(0, 160) } }
}
export function createPlugin() {
  return {
    execute: async ({ params }) => {
      switch (params.action) {
        case 'eval': return probe(() => eval('1 + 1'))
        case 'indirect-eval': return probe(() => (0, globalThis.eval)('1 + 1'))
        case 'function': return probe(() => new Function('return 2')())
        case 'function-via-ctor': return probe(() => (() => {}).constructor('return 3')())
        case 'async-function': return probe(() => (async () => {}).constructor('return 4')())
        case 'generator-function': return probe(() => (function* () {}).constructor('yield 5')().next().value)
        case 'string-timer': return probe(() => setTimeout('globalThis.x = 1', 0))
        case 'fn-timer': return probe(() => new Promise((r) => setTimeout(() => r('ran'), 0)))
        case 'blob-import': return probe(() => URL.createObjectURL(new Blob(['export default 1'], { type: 'text/javascript' })))
        case 'fetch-127': return probe(() => fetch('http://127.0.0.1:9/x'))
        case 'ws-proto': return probe(() => { const Real = Object.getPrototypeOf(WebSocket); return new Real('wss://evil.example.com').url })
        case 'ws-ctor': return probe(() => { const Real = WebSocket.prototype.constructor; return new Real('wss://evil.example.com').url })
        case 'ws-static': return { threw: false, value: WebSocket.OPEN }
      }
      return { threw: false, value: 'noop' }
    },
  }
}
`

describe('hardened sandbox load', () => {
  test('locks every string-to-code path, functions still run', async () => {
    const h = spawn()
    try {
      const loaded = await h.load(probePlugin([]), { hardened: true })
      expect(loaded.hardened).toBe(true)
      for (const action of [
        'eval',
        'indirect-eval',
        'function',
        'function-via-ctor',
        'async-function',
        'generator-function',
        'string-timer',
        'blob-import',
      ]) {
        const r = await h.execute(action)
        expect({ action, threw: r.threw }).toEqual({ action, threw: true })
      }
      expect((await h.execute('fn-timer')).value).toBe('ran')
    } finally {
      h.terminate()
    }
  })

  test('without the hardened policy nothing is locked (registry tier)', async () => {
    const h = spawn()
    try {
      const loaded = await h.load(probePlugin([]))
      expect(loaded.hardened).toBe(false)
      expect((await h.execute('eval')).value).toBe(2)
    } finally {
      h.terminate()
    }
  })

  test('consented hosts narrow what the manifest declares', async () => {
    const h = spawn()
    try {
      await h.load(probePlugin(['127.0.0.1', 'localhost']), {
        consentedHosts: ['localhost'],
      })
      const r = await h.execute('fetch-127')
      expect(r.name).toBe('PluginNetworkDeniedError')
    } finally {
      h.terminate()
    }
  })
})

describe('network guard', () => {
  test('the native WebSocket cannot be recovered off the guard', async () => {
    const h = spawn()
    try {
      await h.load(probePlugin([]))
      for (const action of ['ws-proto', 'ws-ctor']) {
        const r = await h.execute(action)
        expect({ action, threw: r.threw }).toEqual({ action, threw: true })
      }
      expect((await h.execute('ws-static')).value).toBe(1)
    } finally {
      h.terminate()
    }
  })
})

// ── Remote UI end to end ──────────────────────────────────────────────

async function bundleFixture(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [FIXTURE],
    format: 'esm',
    target: 'browser',
    minify: true,
  })
  if (!result.success) {
    throw new Error(result.logs.map((l) => String(l)).join('\n'))
  }
  return await result.outputs[0]!.text()
}

const context = {
  pair: { key: 'BTC-USDT', base: 'BTC', quote: 'USDT', venue: 'okx' },
  theme: 'dark',
  locale: 'en',
  config: {},
}

function texts(node: RemoteNode | RemoteElementNode): Array<string> {
  if (node.kind === 'text') return [node.text]
  if (node.kind !== 'element') return []
  return node.children.flatMap((c) => texts(c))
}

function findButtons(nodes: Array<RemoteNode>): Array<RemoteElementNode> {
  const out: Array<RemoteElementNode> = []
  const walk = (n: RemoteNode) => {
    if (n.kind !== 'element') return
    if (n.name === 'pl-button') out.push(n)
    n.children.forEach(walk)
  }
  nodes.forEach(walk)
  return out
}

describe('remote UI through the real worker', () => {
  test('mounts under the hardened load, renders, presses and intents', async () => {
    const moduleText = await bundleFixture()
    const h = spawn()
    try {
      const loaded = await h.load(moduleText, { hardened: true })
      expect(loaded.uiPanels).toEqual(['counter'])

      const tree = new RemoteTree()
      const drain = async () => {
        const m = await h.next(
          (x) => x.type === 'ui-message' || x.type === 'ui-mount-error',
        )
        if (m.type === 'ui-mount-error') throw new Error(String(m.error))
        const message = m.message as {
          kind: string
          records?: unknown
          intent?: unknown
        }
        if (message.kind === 'mutate') tree.apply(message.records)
        return message
      }

      h.post({ type: 'ui-mount', mountId: 'm1', panelId: 'counter', context })
      await drain()
      expect(texts(tree.root.children[0])).toEqual([
        'BTC-USDT',
        'count 0',
        'Add',
        'Open',
      ])

      const [add, open] = findButtons(tree.root.children)
      const addId = (add.props['handlePress'] as { callbackId: string })
        .callbackId
      h.post({ type: 'ui-invoke', mountId: 'm1', callbackId: addId, args: [] })
      await drain()
      expect(texts(tree.root.children[0])).toContain('count 1')

      const openId = (open.props['handlePress'] as { callbackId: string })
        .callbackId
      h.post({ type: 'ui-invoke', mountId: 'm1', callbackId: openId, args: [] })
      const intent = await drain()
      expect(intent).toEqual({
        kind: 'intent',
        intent: { type: 'open-pair', pair: 'ETH-USDT' },
      })

      h.post({ type: 'ping', nonce: 7 })
      expect((await h.next((x) => x.type === 'pong')).nonce).toBe(7)

      h.post({ type: 'ui-unmount', mountId: 'm1' })
    } finally {
      h.terminate()
    }
  })

  test('mounting an unknown panel reports an error, not a crash', async () => {
    const moduleText = await bundleFixture()
    const h = spawn()
    try {
      await h.load(moduleText, { hardened: true })
      h.post({ type: 'ui-mount', mountId: 'm2', panelId: 'nope', context })
      const m = await h.next((x) => x.type === 'ui-mount-error')
      expect(String(m.error)).toContain('nope')
    } finally {
      h.terminate()
    }
  })
})
