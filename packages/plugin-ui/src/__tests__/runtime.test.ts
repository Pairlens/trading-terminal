// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders real panels through the worker runtime (Preact + the Remote DOM
 * polyfill, as in the sandbox) and checks what would cross to the host.
 */
import { describe, expect, test } from 'bun:test'
import { h } from 'preact'
import { useState } from 'preact/hooks'

import { Button, Stack, Table, Text } from '../components'
import { usePanePair } from '../hooks'
import { createCommitScheduler, definePanels } from '../runtime'
import {
  CALLBACK_MARKER,
  MUTATION_TYPE_INSERT_CHILD,
  REMOTE_UI_PROTOCOL_VERSION,
} from '../schema'
import type { ComponentChild } from 'preact'
import type { RemotePanelContext, RemotePanelMessage } from '../schema'

const context: RemotePanelContext = {
  pair: { key: 'BTC-USDT', base: 'BTC', quote: 'USDT', venue: 'okx' },
  theme: 'dark',
  locale: 'en',
  config: {},
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

function mountPanel(Panel: () => ComponentChild) {
  const sent: Array<RemotePanelMessage> = []
  const runtime = definePanels({ main: Panel })
  const mounted = runtime.mount('main', {
    context,
    send: (m) => sent.push(structuredClone(m)),
  })
  return { runtime, mounted, sent }
}

type Node = {
  id: string
  type: number
  element?: string
  data?: string
  properties?: Record<string, unknown>
  children?: Array<Node>
}

const findAll = (node: Node, element: string, out: Array<Node> = []) => {
  if (node.element === element) out.push(node)
  for (const child of node.children ?? []) findAll(child, element, out)
  return out
}

const firstTree = (sent: Array<RemotePanelMessage>): Node => {
  const m = sent.find((x) => x.kind === 'mutate')
  if (m?.kind !== 'mutate') throw new Error('no mutate')
  const insert = m.records[0] as [number, string, Node, number]
  expect(insert[0]).toBe(MUTATION_TYPE_INSERT_CHILD)
  return insert[2]
}

describe('definePanels', () => {
  test('declares its protocol and panels, and refuses unknown ids', () => {
    const runtime = definePanels({ a: () => null, b: () => null })
    expect(runtime.protocol).toBe(REMOTE_UI_PROTOCOL_VERSION)
    expect(runtime.panels).toEqual(['a', 'b'])
    expect(() =>
      runtime.mount('constructor', { context, send: () => {} }),
    ).toThrow()
  })

  test('streams a tree of pl-* elements with the pair from context', async () => {
    const { sent, mounted } = mountPanel(() =>
      h(Stack, { gap: 'sm' }, h(Text, { variant: 'mono' }, usePanePair()?.key)),
    )
    await settle()
    const tree = firstTree(sent)
    expect(tree.element).toBe('pl-stack')
    expect(tree.properties).toEqual({
      direction: undefined,
      gap: 'sm',
      align: undefined,
      justify: undefined,
      wrap: undefined,
      grow: undefined,
    })
    const text = findAll(tree, 'pl-text')[0]
    expect(text.properties?.['variant']).toBe('mono')
    expect(text.children?.[0]?.data).toBe('BTC-USDT')
    mounted.unmount()
  })

  test('functions cross as callback markers and invoke runs them', async () => {
    function Counter() {
      const [n, setN] = useState(0)
      return h(Button, { onPress: () => setN(n + 1) }, `count ${n}`)
    }
    const { sent, mounted } = mountPanel(Counter)
    await settle()
    const button = findAll(firstTree(sent), 'pl-button')[0]
    const marker = button.properties?.['handlePress'] as Record<string, string>
    expect(Object.keys(marker)).toEqual([CALLBACK_MARKER])
    const id = marker[CALLBACK_MARKER]
    expect(id).toBe(`${button.id}:handlePress`)

    const before = sent.length
    mounted.invoke(id, [])
    await settle()
    const updates = sent
      .slice(before)
      .flatMap((m) => (m.kind === 'mutate' ? m.records : [])) as Array<
      Array<unknown>
    >
    expect(updates.some((r) => r.includes('count 1'))).toBe(true)
    // The stable wrapper means re-rendering did not resend the callback.
    expect(updates.some((r) => r.includes('handlePress'))).toBe(false)
    mounted.unmount()
  })

  test('table presses resolve rows by key, not by stale index', async () => {
    const pressed: Array<string> = []
    const rows = [
      { id: 'a', v: 1 },
      { id: 'b', v: 2 },
    ]
    const { sent, mounted } = mountPanel(() =>
      h(Table<{ id: string; v: number }>, {
        columns: [{ key: 'id', label: 'Id' }],
        rows,
        rowKey: 'id',
        onRowPress: (row) => pressed.push(row.id),
      }),
    )
    await settle()
    const table = firstTree(sent)
    const marker = table.properties?.['handleRowPress'] as Record<
      string,
      string
    >
    mounted.invoke(marker[CALLBACK_MARKER], ['b', 0])
    mounted.invoke(marker[CALLBACK_MARKER], [null, 0])
    expect(pressed).toEqual(['b', 'a'])
    mounted.unmount()
  })

  test('a throwing panel reports the error and draws pl-error', async () => {
    const { sent, mounted } = mountPanel(() => {
      throw new Error('boom')
    })
    await settle()
    expect(sent.some((m) => m.kind === 'error' && m.message === 'boom')).toBe(
      true,
    )
    const trees = sent
      .flatMap((m) => (m.kind === 'mutate' ? m.records : []))
      .map((r) => (r as [number, string, Node])[2])
      .filter((n) => typeof n === 'object')
    expect(trees.some((n) => n.element === 'pl-error')).toBe(true)
    mounted.unmount()
  })

  test('nothing is sent after unmount', async () => {
    const { sent, mounted } = mountPanel(() => h(Text, {}, 'x'))
    await settle()
    mounted.unmount()
    const after = sent.length
    mounted.setContext({ ...context, pair: null })
    mounted.invoke('0:handlePress', [])
    await settle()
    expect(sent.length).toBe(after)
  })
})

describe('createCommitScheduler', () => {
  test('first flush is immediate, the next waits out the interval', async () => {
    let clock = 1000
    const schedule = createCommitScheduler(() => clock)
    const flushed: Array<number> = []
    schedule(() => flushed.push(1))
    await Promise.resolve()
    expect(flushed).toEqual([1])
    clock += 5
    schedule(() => flushed.push(2))
    await Promise.resolve()
    expect(flushed).toEqual([1])
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(flushed).toEqual([1, 2])
  })
})
