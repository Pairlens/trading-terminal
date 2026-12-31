// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { RemoteChildren } from '../remote-elements'
import { RemoteTree } from '@/lib/plugins/remote-ui/remote-tree'

function render(element: string, properties: Record<string, unknown>) {
  const tree = new RemoteTree()
  const node = { id: '1', type: 1, element, properties, children: [] }
  tree.apply([[0, '~', node, 0]])
  return renderToStaticMarkup(
    <RemoteChildren
      nodes={tree.root.children}
      host={{ invoke: () => {}, openLink: () => {} }}
    />,
  )
}

function attributes(html: string, selector: string) {
  const matches: Array<Record<string, string>> = []
  new HTMLRewriter()
    .on(selector, {
      element(el) {
        matches.push(Object.fromEntries(el.attributes))
      },
    })
    .transform(html)
  return matches
}

test('text columns share space while numeric columns stay compact', () => {
  const html = render('pl-table', {
    columns: [
      { key: 'from', label: 'From' },
      { key: 'to', label: 'To' },
      { key: 'count', label: 'Count', format: 'number', align: 'end' },
    ],
    rows: [{ from: 'North', to: 'South', count: 12 }],
  })
  expect(attributes(html, 'table.w-full')).toHaveLength(1)
  expect(attributes(html, 'th.w-full, td.w-full')).toHaveLength(0)
  expect(attributes(html, 'th[scope=col].truncate')).toHaveLength(2)
  expect(attributes(html, 'td.truncate')).toHaveLength(2)
  expect(attributes(html, 'td.whitespace-nowrap.text-right')).toHaveLength(1)
})

describe('remote chart', () => {
  const chart = (values: Array<number | null>, kind = 'bars') =>
    render('pl-chart', {
      kind,
      height: 'sm',
      label: 'Change',
      points: values.map((v, t) => ({ t, v })),
    })

  // The small chart has 60 drawable pixels and two pixels of padding per side.
  const bars = (values: Array<number | null>) =>
    attributes(chart(values), 'rect').map(({ y, height }) => [
      Number(y),
      Number(height),
    ])

  test('negative bars descend from zero inside the view box', () => {
    expect(bars([-1, -2, -3])).toEqual([
      [2, 20],
      [2, 40],
      [2, 60],
    ])
    expect(bars([-5])).toEqual([[2, 60]])
    expect(bars([-1, null, -1])).toEqual([
      [2, 60],
      [2, 60],
    ])
  })

  test('positive, mixed and zero series keep their baselines', () => {
    expect(bars([1, 2])).toEqual([
      [32, 30],
      [2, 60],
    ])
    expect(bars([-1, 0, 1])).toEqual([
      [32, 30],
      [32, 0.5],
      [2, 30],
    ])
    expect(bars([0])).toEqual([[62, 0.5]])
  })

  test('gaps leave space without drawing a bar', () => {
    expect(attributes(chart([null, -1]), 'rect')[0].x).toBe('57.5')
    expect(bars([null, -1])).toEqual([[2, 60]])
    expect(chart([null, null])).not.toContain('<svg')
  })

  test('lines and areas still span the data range', () => {
    for (const kind of ['line', 'area']) {
      expect(chart([-2, -1], kind)).toContain('d="M0.00,62.00L100.00,2.00"')
    }
  })
})
