// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Favorites are stored as bare tool keys, so the key function and the list of
 * tools have to agree forever: a key that no longer resolves is a pinned tool
 * that silently vanishes from a user's toolbar.
 */
import { describe, expect, it } from 'bun:test'

import { drawingToolKey } from '../chart-drawing-tools'
import { DRAWING_FAMILIES, findDrawingTool } from '../drawings/tools'

describe('drawingToolKey', () => {
  it('is the tool type on its own', () => {
    expect(drawingToolKey('hline')).toBe('hline')
    expect(drawingToolKey('hline', {})).toBe('hline')
    expect(drawingToolKey('hline', null)).toBe('hline')
  })

  it('separates path presets, which a user reads as different tools', () => {
    expect(drawingToolKey('path', { preset: 'star' })).toBe('path:star')
    expect(drawingToolKey('path', { preset: 'diamond' })).toBe('path:diamond')
  })

  it('ignores meta that carries no preset', () => {
    expect(drawingToolKey('path', { color: '#fff' })).toBe('path')
  })
})

describe('the tools', () => {
  const tools = DRAWING_FAMILIES.flatMap((family) => family.tools)

  it('have a key each, which finds the same tool again', () => {
    expect(new Set(tools.map(({ key }) => key)).size).toBe(tools.length)
    for (const tool of tools) {
      expect(tool.key).toBe(drawingToolKey(tool.tool, tool.meta))
      expect(findDrawingTool(tool.key)).toBe(tool)
    }
  })

  it('answer nothing for a key this build no longer ships', () => {
    expect(findDrawingTool('gone-in-a-later-release')).toBeUndefined()
  })
})
