// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  checkFile,
  colourKey,
  coloursIn,
  isChecked,
  textsIn,
  unusedComponents,
  withoutComments,
} from '../check-look.ts'

const PANE = 'apps/terminal/src/components/some-pane.tsx'
const known = new Set([
  '000000',
  'ffffff',
  ...coloursIn('a { color: #ddb049 }'),
])
const found = (line: string, file = PANE) =>
  checkFile(file, line, known).map((finding) => finding.found)

describe('the old look is refused', () => {
  for (const line of [
    '<b className="text-amber-500" />',
    '<b className="hover:bg-emerald-500/10" />',
    '<b className="border-l-blue-400" />',
    '<b className="bg-sidebar" />',
    'a { background: var(--sidebar-accent); }',
    'a { color: var(--orb-1); }',
    '<h1 className="font-serif text-2xl" />',
    '<div className="bg-muted/40" />',
    '<div className="bg-card backdrop-blur-md" />',
    '<p className="text-[10px] font-medium uppercase tracking-wider" />',
    '<p className="tracking-[0.08em] uppercase" />',
    '<div className="shadow-[0_0_20px_var(--primary)]" />',
    "const style = { boxShadow: '0 0 12px red' }",
    "import { toast } from 'sonner'",
    '<div className="bg-gradient-to-r" />',
    'a { background: linear-gradient(red, blue); }',
    '<div className="bg-[#ffb020]" />',
    'a { color: rgb(255 176 32 / 0.5); }',
    'a { color: oklch(0.7 0.1 74); }',
  ]) {
    test(line, () => expect(found(line)).not.toEqual([]))
  }
})

describe('the new look is not', () => {
  for (const line of [
    '<b className="text-up bg-well rounded-pick" />',
    '<b className="bg-muted text-muted-foreground" />',
    '<b className="bg-field-iris text-ink" />',
    // Tight letters at a huge size are a drawing, not a label.
    '<b className="text-[420px] tracking-[-0.08em] uppercase" />',
    '<b className="shadow-[0_0_0_2px_var(--card)]" />',
    '<b className="[mask-image:linear-gradient(transparent,black)]" />',
    'const hue = "#DDB049"',
    'a { background: rgb(221 176 73 / 0.4); }',
    'a { fill: url(#fade); }',
    '<a href="https://example.com/#abc" />',
    'const text = "burn position"  // of #918273',
    '/* it used to be #ffb020, with a backdrop-blur */',
  ]) {
    test(line, () => expect(found(line)).toEqual([]))
  }
})

test('a reason on the line above, or on the line, lets one through', () => {
  const fade = 'a { background: linear-gradient(red, blue); }'
  expect(found(`/* look-ok: the fade */\n${fade}`)).toEqual([])
  expect(found(`${fade} /* look-ok: the fade */`)).toEqual([])
  expect(found(`/* look-ok: the fade */\n\n${fade}`)).not.toEqual([])
})

test('a finding says which line, comments and all', () => {
  const source = '/*\n * two\n */\n\n<b className="text-red-500" />'
  expect(checkFile(PANE, source, known)[0].line).toBe(5)
  expect(withoutComments(source).split('\n')).toHaveLength(5)
})

test('the site may draw a gradient and the product may not', () => {
  const line = 'a { background: linear-gradient(red, blue); }'
  expect(found(line, 'apps/marketing/src/styles/pages/home.css')).toEqual([])
  expect(found(line, 'packages/ui/src/styles.css')).toHaveLength(1)
})

test('one colour has one key, however it is written', () => {
  for (const same of [
    '#ddb049',
    '#DDB049',
    '#ddb04940',
    'rgb(221 176 73)',
    'rgba(221, 176, 73, 0.4)',
  ]) {
    expect(colourKey(same)).toBe('ddb049')
  }
  expect(colourKey('#fff')).toBe(colourKey('#ffffff'))
  expect(colourKey('hsla(60, 8%, 10%, 0.2)')).toBe(colourKey('hsl(60 8% 10%)'))
})

test('other people’s work and our own tests are left alone', () => {
  expect(isChecked(PANE)).toBe(true)
  expect(isChecked('apps/terminal/public/turnstile.html')).toBe(true)
  expect(isChecked('apps/registry/community/someone/src/index.ts')).toBe(false)
  expect(isChecked('apps/terminal/src/lib/__tests__/look.test.ts')).toBe(false)
  expect(isChecked('apps/terminal/public/_sdk/react.js')).toBe(false)
})

test('a component is in use when anything but the index imports it', () => {
  const ui = 'packages/ui/src/components/ui/'
  const files = new Map([
    [`${ui}button.tsx`, ''],
    [`${ui}badge.tsx`, "import { cn } from '../../lib/utils'"],
    [`${ui}dialog.tsx`, "import { Button } from './button'"],
    ['packages/ui/src/index.ts', "export * from './components/ui/dialog'"],
    [PANE, "import { Badge } from '@pairlens/ui/components/ui/badge'"],
  ])
  expect(unusedComponents(files)).toEqual(['dialog'])
})

test('class lists are read whole, imports are not', () => {
  const source = `import { a } from './a-b'\nconst b = cva("bg-well p-2", { size: 'h-8' })`
  expect(textsIn(source)).toEqual(new Set(['bg-well p-2', 'h-8']))
})
