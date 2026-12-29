// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two tools under the chart and the four on top of the sheet are what
 * somebody has written down on their device, maybe by an older version.
 */
import { describe, expect, test } from 'bun:test'

import {
  FIRST_TOOLS,
  IN_THE_ROW,
  recentTools,
  withTool,
} from '../chart/use-recent-tools'
import { findDrawingTool } from '@/lib/drawings/tools'

describe('recentTools', () => {
  test('somebody who never took one gets the ones most people want', () => {
    for (const nothing of [null, undefined, 'line', {}, [], ['select']]) {
      expect(recentTools(nothing)).toEqual([...FIRST_TOOLS])
    }
    for (const key of FIRST_TOOLS) expect(findDrawingTool(key)).toBeDefined()
  })

  test('the three slots of an older version are filled up to four', () => {
    expect(recentTools(['select', 'rectangle', 'hline'])).toEqual([
      'rectangle',
      'hline',
      'line',
      'fibonacci',
    ])
  })

  test('what is no tool here is left out, and nothing is there twice', () => {
    expect(
      recentTools(['grid', 7, 'line', 'from-tomorrow', 'line', 'brush']),
    ).toEqual(['line', 'brush', 'hline', 'fibonacci'])
  })
})

describe('withTool', () => {
  test('a tool from the sheet stands first, and the oldest one goes', () => {
    const stored = withTool(['select', ...FIRST_TOOLS], 'path:star')
    expect(recentTools(stored)).toEqual([
      'path:star',
      'line',
      'hline',
      'fibonacci',
    ])
  })

  test('one that is there already only moves up', () => {
    const stored = withTool(['select', ...FIRST_TOOLS], 'text')
    expect(recentTools(stored)).toEqual(['text', 'line', 'hline', 'fibonacci'])
  })

  test('an older version still finds its pointer and its two tools', () => {
    const stored = withTool(null, 'channel')
    expect(stored.slice(0, 1 + IN_THE_ROW)).toEqual([
      'select',
      'channel',
      'line',
    ])
  })
})
