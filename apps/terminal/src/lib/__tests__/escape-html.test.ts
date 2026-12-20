// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { escapeHtml } from '../escape-html'

describe('escapeHtml', () => {
  it('neutralises markup and attribute breakouts', () => {
    expect(escapeHtml(`i1021 <img src=x onerror=alert('x')>`)).toBe(
      'i1021 &lt;img src=x onerror=alert(&#39;x&#39;)&gt;',
    )
    expect(escapeHtml('"a" & b')).toBe('&quot;a&quot; &amp; b')
  })

  it('leaves plain names alone', () => {
    expect(escapeHtml('BTC desk / scalping')).toBe('BTC desk / scalping')
  })
})

// i18next runs with escapeValue: false, so any t() output that is rendered
// through dangerouslySetInnerHTML must escape every interpolated value.
describe('HTML-rendered translations', () => {
  it('the workspace delete dialog escapes the workspace name', () => {
    const src = readFileSync(
      join(
        import.meta.dir,
        '../../components/workspace/workspace-tree-sidebar.tsx',
      ),
      'utf8',
    )
    const sink = src.slice(src.indexOf('dangerouslySetInnerHTML'))
    expect(sink).toMatch(
      /t\('workspace\.deleteDescription',\s*\{\s*name:\s*escapeHtml\(/,
    )
  })
})
