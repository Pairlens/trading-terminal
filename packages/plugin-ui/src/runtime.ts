// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Worker side of remote UI: renders a plugin's Preact panel into a Remote DOM
 * tree inside the sandbox worker and streams the mutations to the terminal.
 *
 * Importing this module installs Remote DOM's minimal DOM polyfill on the
 * worker's global scope. That is what lets Preact run with no real DOM. It is
 * only ever bundled into plugin code; the terminal imports `./schema` alone.
 */
import '@remote-dom/core/polyfill'
import { BatchingRemoteConnection } from '@remote-dom/core/elements'
import { Component, h, render } from 'preact'

import { ROOT_ELEMENT, defineRemoteElements } from './elements'
import { PanelRuntimeContext, createActions } from './hooks'
import {
  CALLBACK_MARKER,
  MUTATION_TYPE_INSERT_CHILD,
  MUTATION_TYPE_UPDATE_PROPERTY,
  NODE_TYPE_ELEMENT,
  REMOTE_UI_LIMITS,
  REMOTE_UI_PROTOCOL_VERSION,
} from './schema'
import type {
  RemoteMountedPanel,
  RemotePanelContext,
  RemotePanelMessage,
  RemotePanelsRuntime,
} from './schema'
import type { ComponentChildren, ComponentType } from 'preact'

// ── Callbacks ───────────────────────────────────────────────────────

/** Most live callback slots kept per panel before the oldest are dropped. */
const MAX_CALLBACK_SLOTS = 10_000

type AnyFn = (...args: Array<unknown>) => unknown

/**
 * Functions cannot cross postMessage. Each callback prop gets a stable slot
 * id (`<nodeId>:<prop>`) and the latest function for that slot is kept here;
 * the host holds only the id and posts it back when the user acts.
 */
export class CallbackTable {
  private readonly slots = new Map<string, AnyFn>()

  register(slot: string, fn: AnyFn): { [CALLBACK_MARKER]: string } {
    this.slots.delete(slot)
    this.slots.set(slot, fn)
    if (this.slots.size > MAX_CALLBACK_SLOTS) {
      const oldest = this.slots.keys().next().value
      if (oldest !== undefined) this.slots.delete(oldest)
    }
    return { [CALLBACK_MARKER]: slot }
  }

  invoke(slot: string, args: Array<unknown>): void {
    this.slots.get(slot)?.(...args)
  }

  clear(): void {
    this.slots.clear()
  }
}

type SerializedNode = {
  id: string
  type: number
  properties?: Record<string, unknown>
  children?: Array<SerializedNode>
}

function encodeProperties(
  id: string,
  properties: Record<string, unknown> | undefined,
  callbacks: CallbackTable,
): void {
  if (!properties) return
  for (const key of Object.keys(properties)) {
    const value = properties[key]
    if (typeof value === 'function') {
      properties[key] = callbacks.register(`${id}:${key}`, value as AnyFn)
    }
  }
}

function encodeNode(node: SerializedNode, callbacks: CallbackTable): void {
  if (node.type !== NODE_TYPE_ELEMENT) return
  encodeProperties(node.id, node.properties, callbacks)
  for (const child of node.children ?? []) encodeNode(child, callbacks)
}

/** Replace every function in a batch of records with a callback reference. */
export function encodeRecords(
  records: Array<Array<unknown>>,
  callbacks: CallbackTable,
): Array<Array<unknown>> {
  for (const record of records) {
    if (record[0] === MUTATION_TYPE_INSERT_CHILD) {
      encodeNode(record[2] as SerializedNode, callbacks)
    } else if (record[0] === MUTATION_TYPE_UPDATE_PROPERTY) {
      const value = record[3]
      if (typeof value === 'function') {
        record[3] = callbacks.register(
          `${String(record[1])}:${String(record[2])}`,
          value as AnyFn,
        )
      }
    }
  }
  return records
}

// ── Commit pacing ───────────────────────────────────────────────────

const MIN_COMMIT_INTERVAL_MS = Math.ceil(
  1000 / REMOTE_UI_LIMITS.commitsPerSecond,
)

/**
 * The host allows a panel about 30 batches a second. Pace commits here so an
 * honest panel that re-renders on every tick of a stream never comes near
 * that: the first change after a quiet spell goes out on the next microtask,
 * anything sooner waits for the interval and is merged into one batch.
 */
export function createCommitScheduler(
  now: () => number = () => performance.now(),
): (flush: () => void) => void {
  let last = Number.NEGATIVE_INFINITY
  return (flush) => {
    const run = () => {
      last = now()
      flush()
    }
    const wait = last + MIN_COMMIT_INTERVAL_MS - now()
    if (wait <= 0) queueMicrotask(run)
    else setTimeout(run, wait)
  }
}

// ── Panel host ──────────────────────────────────────────────────────

type PanelHostProps = {
  context: RemotePanelContext
  actions: ReturnType<typeof createActions>
  onError: (message: string) => void
  children?: ComponentChildren
}

/** Error boundary + context provider around one plugin panel. */
class PanelHost extends Component<PanelHostProps, { failed: boolean }> {
  state = { failed: false }

  componentDidCatch(error: unknown) {
    this.setState({ failed: true })
    this.props.onError(error instanceof Error ? error.message : String(error))
  }

  render() {
    if (this.state.failed) {
      return h('pl-error', {
        message: 'This panel hit an error and stopped.',
        handleRetry: () => this.setState({ failed: false }),
      })
    }
    return h(
      PanelRuntimeContext.Provider,
      { value: { context: this.props.context, actions: this.props.actions } },
      this.props.children,
    )
  }
}

/**
 * Register a plugin's panels. Return the result as `ui` from `createPlugin`:
 *
 * ```ts
 * export function createPlugin() {
 *   return { execute: async () => null, ui: definePanels({ mentions: Mentions }) }
 * }
 * ```
 *
 * Each key must match a `contributes.panels[].id` declared with
 * `"render": "remote"` in the manifest.
 */
export function definePanels(
  panels: Record<string, ComponentType>,
): RemotePanelsRuntime {
  return {
    protocol: REMOTE_UI_PROTOCOL_VERSION,
    panels: Object.keys(panels),
    mount(panelId, host): RemoteMountedPanel {
      const Panel = Object.prototype.hasOwnProperty.call(panels, panelId)
        ? panels[panelId]
        : undefined
      if (!Panel) throw new Error(`This plugin has no panel "${panelId}"`)

      defineRemoteElements()
      const callbacks = new CallbackTable()
      const send = (message: RemotePanelMessage) => host.send(message)

      let mounted = true
      const connection = new BatchingRemoteConnection(
        {
          call: () => undefined,
          mutate: (records) => {
            if (!mounted) return
            send({
              kind: 'mutate',
              records: encodeRecords(
                records as unknown as Array<Array<unknown>>,
                callbacks,
              ),
            })
          },
        },
        { batch: createCommitScheduler() },
      )

      const root = document.createElement(ROOT_ELEMENT) as unknown as {
        connect: (connection: BatchingRemoteConnection) => void
      } & Element
      root.connect(connection)

      const actions = createActions((intent) =>
        send({ kind: 'intent', intent }),
      )
      const onError = (message: string) => send({ kind: 'error', message })
      let context = host.context

      const draw = () =>
        render(h(PanelHost, { context, actions, onError }, h(Panel, {})), root)

      draw()

      return {
        setContext(next) {
          if (!mounted) return
          context = next
          draw()
        },
        invoke(callbackId, args) {
          if (!mounted) return
          try {
            callbacks.invoke(callbackId, args)
          } catch (err) {
            onError(err instanceof Error ? err.message : String(err))
          }
        },
        unmount() {
          if (!mounted) return
          render(null, root)
          mounted = false
          callbacks.clear()
        },
      }
    },
  }
}
