// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'

import { BUILTIN_WORKSPACE_TEMPLATES } from '../catalog'
import { startingBoards } from '../starting-boards'
import type { WorkspaceTemplate } from '../types'

const slugs = (templates: Array<WorkspaceTemplate>) =>
  templates.map((template) => template.id.replace('template:', ''))

describe('the boards somebody can start from', () => {
  test('are for four kinds of trader on a spot market', () => {
    expect(
      slugs(startingBoards(BUILTIN_WORKSPACE_TEMPLATES, 'spot', 1500)),
    ).toEqual([
      'scalpers-cockpit',
      'day-trader-pro',
      'ai-research-desk',
      'swing-overview',
    ])
  })

  test('are always four, whatever is being traded', () => {
    for (const cls of INSTRUMENT_CLASSES) {
      const picked = startingBoards(BUILTIN_WORKSPACE_TEMPLATES, cls, 1500)
      expect(new Set(slugs(picked)).size).toBe(4)
    }
  })

  test('lead with the ones that fit the window', () => {
    const wide = startingBoards(BUILTIN_WORKSPACE_TEMPLATES, 'spot', 3440)
    expect(wide.at(0)?.facets.screenSizes).toContain('wide')
  })

  test('are never somebody else’s', () => {
    const shared = {
      ...BUILTIN_WORKSPACE_TEMPLATES[0],
      id: 'community:1',
      community: { submissionId: '1' },
    } as unknown as WorkspaceTemplate
    expect(startingBoards([shared], 'spot', 1500)).toEqual([])
  })
})
