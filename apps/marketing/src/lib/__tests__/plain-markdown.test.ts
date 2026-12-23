// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'
import { Glob } from 'bun'
import { plainMarkdown } from '../plain-markdown'

const DOCS = `${import.meta.dir}/../../content/docs`

test('keeps what a component is wrapped around', () => {
  expect(
    plainMarkdown(
      [
        "import Callout from '@/components/docs/mdx/Callout.astro'",
        '',
        'Before.',
        '',
        '<Callout type="warn" title="Careful">',
        '  Read this.',
        '</Callout>',
        '',
        '<NextSteps',
        "  items={[{ title: 'A > B', href: '/docs/x' }]}",
        '/>',
        '',
        'After.',
      ].join('\n'),
    ),
  ).toBe('Before.\n\n  Read this.\n\nAfter.')
})

test('leaves code alone', () => {
  const code = [
    '```tsx',
    "import { Chart } from 'charts'",
    '<Chart',
    '  bars={bars}',
    '/>',
    '```',
  ].join('\n')
  expect(plainMarkdown(code)).toBe(code)
})

test('no article keeps a component or an import', async () => {
  for (const file of new Glob('*.mdx').scanSync(DOCS)) {
    const text = plainMarkdown(
      (await Bun.file(`${DOCS}/${file}`).text()).replace(/^---[\s\S]*?---/, ''),
    ).replace(/^```[\s\S]*?^```$/gm, '')
    expect(text).not.toMatch(/^import\s/m)
    expect(text).not.toMatch(/^<\/?[A-Z]/m)
  }
})
