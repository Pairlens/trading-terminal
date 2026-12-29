// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { asSchema } from 'ai'

import { AssistantSurfaceRegistry } from '../surface-registry'
import {
  OPEN_TOOLS,
  TOOL_LIMIT,
  TOOL_SETS,
  TOOL_SET_IDS,
  buildOpenToolsTool,
  describedTools,
  toolSetOf,
  toolSetsOnScreen,
  toolSetsUsed,
} from '../tool-sets'
import { buildAssistantToolSet } from '../tools'
import { buildWorkspaceAuthoringActions } from '../workspace-authoring-tools'
import { guideText } from '../guides'
import type { AssistantDeps } from '../tool-deps'
import type { UIMessage } from 'ai'
import { buildBoardActions } from '@/lib/layout/board-actions'

function stubDeps(overrides: Partial<AssistantDeps> = {}): AssistantDeps {
  return {
    pluginManager: {} as AssistantDeps['pluginManager'],
    getMarketData: () => null,
    getChart: () => null,
    getWorkbench: () => null,
    getFocus: () => ({}),
    navigate: () => {},
    registry: new AssistantSurfaceRegistry(),
    ...overrides,
  }
}

const openTools = buildOpenToolsTool({
  guideText,
  open: (sets) => ({ opened: sets, guides: [] }),
})

/** The board's own actions, published by the pane grid while one is open. */
const ON_A_BOARD = [
  ...buildBoardActions({} as never).map(({ name }) => name),
  'save_current_workspace',
  // With a second chart on it.
  'use_chart',
]

describe('what is filed where', () => {
  test('every filed name is a tool that exists', () => {
    const known = new Set([
      ...Object.keys(buildAssistantToolSet(stubDeps())),
      ...buildWorkspaceAuthoringActions({} as never).map(({ name }) => name),
      ...ON_A_BOARD,
    ])
    const filed = TOOL_SET_IDS.flatMap((id) => TOOL_SETS[id].tools)
    expect(filed.filter((name) => !known.has(name))).toEqual([])
    expect(new Set(filed).size).toBe(filed.length)
  })

  // The number that keeps creeping up. A tool that most questions need
  // belongs here; one for a special job belongs in a set.
  test('the everyday tools stay few and small', async () => {
    const everyday = Object.entries({
      ...openTools,
      ...buildAssistantToolSet(stubDeps()),
    }).filter(([name]) => toolSetOf(name) === null)
    let size = 0
    for (const [name, { description, inputSchema }] of everyday)
      size += JSON.stringify({
        name,
        description,
        parameters: await asSchema(inputSchema).jsonSchema,
      }).length
    expect(everyday.length).toBeLessThanOrEqual(48)
    expect(size).toBeLessThan(30_000)
  })

  test('a conversation that has been everywhere stays under the limit', () => {
    const available = [
      ...Object.keys({ ...openTools, ...buildAssistantToolSet(stubDeps()) }),
      ...buildWorkspaceAuthoringActions({} as never).map(({ name }) => name),
      ...ON_A_BOARD,
      ...Array.from({ length: 10 }, (_, i) => `a_plugin_pane_${i}`),
    ]
    expect(available.length).toBeGreaterThan(TOOL_LIMIT)
    const described = describedTools(available, new Set(TOOL_SET_IDS))
    expect(described.size).toBeLessThanOrEqual(TOOL_LIMIT)
    // The set opened first gives way, the last one asked for never does.
    expect(described).not.toContain('add_indicator')
    expect(described).toContain('get_nft_book')
    expect(described).toContain('a_plugin_pane_9')
  })

  test('the everyday tools come first, so that they stay cached', () => {
    const sets = Object.keys(buildAssistantToolSet(stubDeps())).map(toolSetOf)
    const firstFiled = sets.findIndex((set) => set !== null)
    expect(sets.slice(firstFiled)).not.toContain(null)
  })
})

describe('what opens a set', () => {
  function over(detail: Record<string, unknown>, surfaceId = 'route') {
    const registry = new AssistantSurfaceRegistry()
    registry.register({
      id: surfaceId,
      getContext: () => ({ summary: 'here', detail }),
    })
    return [...toolSetsOnScreen(stubDeps({ registry }))]
  }

  test('the screen it is about', () => {
    expect(over({ page: 'bots' })).toEqual(['scripts'])
    expect(over({ page: 'workflows' })).toEqual(['automation'])
    expect(over({ page: 'discovery', section: 'stocks' })).toEqual(['stocks'])
    expect(over({ assetClass: 'prediction' })).toEqual(['predictions'])
    expect(over({ assetClass: 'spot' })).toEqual([])
    expect(over({}, 'page:workspace')).toEqual(['boards'])
    expect([
      ...toolSetsOnScreen(stubDeps({ getChart: () => ({}) as never })),
    ]).toEqual(['chart'])
  })

  test('whatever the conversation reached into before', () => {
    const messages = [
      {
        parts: [
          {
            type: 'tool-create_bot',
            toolCallId: '1',
            state: 'output-available',
            input: {},
            output: {},
          },
          {
            type: 'tool-open_tools',
            toolCallId: '2',
            state: 'output-available',
            input: { sets: ['nfts'] },
            output: { opened: ['nfts', 'gone'], guides: [] },
          },
          { type: 'text', text: 'Done.' },
        ],
      },
    ] as Array<Pick<UIMessage, 'parts'>>
    expect([...toolSetsUsed(messages)].sort()).toEqual(['nfts', 'scripts'])
  })
})

describe('open_tools', () => {
  test('tells the model what arrived, and hands over the guide', async () => {
    const said = await openTools[OPEN_TOOLS].toModelOutput!({
      toolCallId: '1',
      input: { sets: ['automation'] },
      output: { opened: ['automation'], guides: ['automation'] },
    })
    const text = String((said as { value: unknown }).value)
    expect(text).toContain('create_workflow')
    expect(text).toContain('What an alert is')
  })
})
