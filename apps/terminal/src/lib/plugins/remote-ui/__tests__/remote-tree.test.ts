// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The host receiver is the security boundary for plugin UI. Each case below
 * is a record a hostile plugin could post directly, bypassing the runtime.
 */
import { describe, expect, test } from 'bun:test'
import { REMOTE_UI_LIMITS } from '@pairlens/plugin-ui/schema'

import { RemoteTree, RemoteTreeError } from '../remote-tree'
import type { RemoteElementNode } from '../remote-tree'

const el = (
  id: string,
  element: string,
  properties: Record<string, unknown> = {},
  children: Array<unknown> = [],
) => ({ id, type: 1, element, properties, children })
const text = (id: string, data: string) => ({ id, type: 3, data })
const insert = (parent: string, node: unknown, index = 0) => [
  0,
  parent,
  node,
  index,
]

function first(tree: RemoteTree): RemoteElementNode {
  const node = tree.root.children[0]
  if (node?.kind !== 'element') throw new Error('no element')
  return node
}

describe('RemoteTree', () => {
  test('builds a valid tree and keeps only schema props', () => {
    const tree = new RemoteTree()
    tree.apply([
      insert(
        '~',
        el('1', 'pl-stack', { gap: 'sm', style: 'color:red', onclick: 'x' }, [
          el(
            '2',
            'pl-text',
            { variant: 'mono', dangerouslySetInnerHTML: { __html: '<img>' } },
            [text('3', 'hello')],
          ),
        ]),
      ),
    ])
    const stack = first(tree)
    expect(stack.props).toEqual({ gap: 'sm' })
    const txt = stack.children[0] as RemoteElementNode
    expect(txt.props).toEqual({ variant: 'mono' })
    expect(tree.size).toBe(3)
  })

  test('faults on an element outside the closed list', () => {
    for (const name of ['div', 'script', 'iframe', 'pl-unknown', '__proto__']) {
      const tree = new RemoteTree()
      expect(() => tree.apply([insert('~', el('1', name))])).toThrow(
        RemoteTreeError,
      )
    }
  })

  test('drops invalid values instead of passing them through', () => {
    const tree = new RemoteTree()
    tree.apply([
      insert(
        '~',
        el('1', 'pl-link', { href: 'javascript:alert(1)' }, [text('2', 'x')]),
      ),
      insert(
        '~',
        el('3', 'pl-button', { handlePress: () => 1, variant: 'nope' }),
        1,
      ),
    ])
    expect(first(tree).props).toEqual({})
    const button = tree.root.children[1] as RemoteElementNode
    expect(button.props).toEqual({})
  })

  test('ignores attribute and event-listener updates', () => {
    const tree = new RemoteTree()
    tree.apply([insert('~', el('1', 'pl-text'))])
    tree.apply([
      [3, '1', 'variant', 'mono', 2],
      [3, '1', 'variant', 'mono', 3],
    ])
    expect(first(tree).props).toEqual({})
    tree.apply([[3, '1', 'variant', 'mono']])
    expect(first(tree).props).toEqual({ variant: 'mono' })
  })

  test('refuses structural tricks', () => {
    const cases: Array<Array<unknown>> = [
      [insert('nope', el('1', 'pl-text'))],
      [insert('~', el('1', 'pl-text')), insert('~', el('1', 'pl-text'), 1)],
      [insert('~', el('1', 'pl-text'), 5)],
      [insert('~', el('1', 'pl-separator', {}, [text('2', 'x')]))],
      [[1, '~', 0]],
      [[2, '1', 'x']],
      [[9, '~']],
      [
        insert('~', {
          id: '1',
          type: 1,
          element: 'pl-text',
          __proto__: { x: 1 },
        }),
      ],
    ]
    for (const records of cases) {
      expect(() => new RemoteTree().apply(records)).toThrow(RemoteTreeError)
    }
  })

  test('enforces depth and node budgets', () => {
    let node: unknown = text('t', 'leaf')
    for (let i = 0; i <= REMOTE_UI_LIMITS.maxDepth; i++) {
      node = el(`d${i}`, 'pl-stack', {}, [node])
    }
    expect(() => new RemoteTree().apply([insert('~', node)])).toThrow(/deeper/)
    const many = Array.from({ length: REMOTE_UI_LIMITS.maxNodes + 1 }, (_, i) =>
      text(`n${i}`, 'x'),
    )
    expect(() =>
      new RemoteTree().apply([insert('~', el('root', 'pl-stack', {}, many))]),
    ).toThrow(/more than/)
  })

  test('cuts long text and keeps indexes aligned on removal', () => {
    const tree = new RemoteTree()
    tree.apply([
      insert(
        '~',
        el('1', 'pl-stack', {}, [
          text('a', 'x'.repeat(REMOTE_UI_LIMITS.maxTextLength + 50)),
          { id: 'c', type: 8, data: 'comment' },
          text('b', 'second'),
        ]),
      ),
    ])
    const stack = first(tree)
    const a = stack.children[0]
    expect(a.kind === 'text' && a.text.length).toBe(
      REMOTE_UI_LIMITS.maxTextLength,
    )
    tree.apply([[1, '1', 0]])
    expect(stack.children.map((c) => c.id)).toEqual(['c', 'b'])
    expect(tree.size).toBe(3)
  })

  test('bumps versions along the changed path only', () => {
    const tree = new RemoteTree()
    tree.apply([
      insert(
        '~',
        el('1', 'pl-stack', {}, [
          el('2', 'pl-text', {}, [text('3', 'a')]),
          el('4', 'pl-text', {}, [text('5', 'b')]),
        ]),
      ),
    ])
    const stack = first(tree)
    const left = stack.children[0] as RemoteElementNode
    const right = stack.children[1] as RemoteElementNode
    const before = {
      root: tree.root.version,
      left: left.version,
      right: right.version,
    }
    tree.apply([[2, '3', 'changed']])
    expect(tree.root.version).toBeGreaterThan(before.root)
    expect(left.version).toBeGreaterThan(before.left)
    expect(right.version).toBe(before.right)
  })
})
