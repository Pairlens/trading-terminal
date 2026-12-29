// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Which tools are on the table ─────────────────────────────────────
//
// The assistant can do about 125 things. Describing all of them on every
// step cost some 80 KB a request: slow and dear on a provider that does not
// cache, more than a free plan allows in a minute on some, within three
// tools of OpenAI's limit of 128, and too much for a model on the user's
// own machine to choose from.
//
// So the everyday tools are always offered and the rest are filed in sets.
// A set comes in three ways: the screen is about it (a chart, the bots
// page), the model asks for it with `open_tools`, or the model simply calls
// one of its tools. It then stays for the rest of the conversation, because
// the tool list is the first thing a provider caches: taking a set away
// again would throw the whole cached conversation out with it.
//
// A tool that is filed nowhere is offered always. That is the right answer
// for a pane or a plugin publishing an action of its own, and the wrong one
// for the tenth tool of a special job: file those here.

import { tool } from 'ai'
import { z } from 'zod'

import type { AssistantDeps } from './tool-deps'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { UIMessage } from 'ai'
import { CHART_ACTION_TOOL_NAMES } from '@/lib/copilot/chart-tools'

export const TOOL_SET_IDS = [
  'chart',
  'scripts',
  'automation',
  'boards',
  'stocks',
  'crypto',
  'predictions',
  'nfts',
] as const

export type ToolSetId = (typeof TOOL_SET_IDS)[number]

type ToolSetEntry = {
  /** Model-facing: the jobs this set is for. */
  about: string
  tools: ReadonlyArray<string>
}

export const TOOL_SETS: Record<ToolSetId, ToolSetEntry> = {
  chart: {
    about:
      'draw on the open chart (levels, trendlines, fibs, notes), add or change indicators, chart type and scale, compare symbols, replay, take a screenshot. Needs a chart on screen',
    tools: [
      ...CHART_ACTION_TOOL_NAMES,
      'get_chart_indicators',
      'get_chart_drawings',
      'use_chart',
    ],
  },
  scripts: {
    about:
      'write, read and test Python indicators and strategies, run backtests, create, read and change bots',
    tools: [
      'list_scripts',
      'get_script',
      'create_script',
      'update_script',
      'delete_file',
      'validate_script',
      'run_backtest',
      'list_venues',
      'set_preview_target',
      'get_sdk_reference',
      'list_bots',
      'get_bot',
      'create_bot',
      'update_bot',
    ],
  },
  automation: {
    about:
      'read, build and change workflows (order plans), alert rules and alert flows. A plain price alert does not need it: create_price_alert is always there',
    tools: [
      'list_workflows',
      'get_workflow',
      'get_step_reference',
      'create_workflow',
      'update_workflow',
      'list_alerts',
      'get_alert',
      'create_simple_alert',
      'update_simple_alert',
      'create_alert_flow',
      'update_alert_flow',
      'bind_alert',
      'get_alert_step_reference',
    ],
  },
  boards: {
    about:
      'the catalogue of panes, the board on screen (add, remove and arrange its panes, and choose the pair each one shows, such as a chart per coin), and the user’s saved workspaces, folders and templates',
    tools: [
      'list_pane_types',
      'list_workspaces',
      'get_workspace',
      'create_workspace',
      'update_workspace',
      'delete_workspace',
      'create_workspace_folder',
      'open_workspace',
      'list_workspace_templates',
      'create_workspace_from_template',
      'list_workspace_panes',
      'add_pane',
      'set_pane_pair',
      'remove_pane',
      'apply_board_layout',
      'save_current_workspace',
    ],
  },
  stocks: {
    about:
      'US equities: trading session, earnings calendar, company fundamentals, IPOs, insider filings',
    tools: [
      'get_market_session',
      'get_earnings_calendar',
      'get_company_fundamentals',
      'get_ipo_calendar',
      'get_insider_activity',
    ],
  },
  crypto: {
    about:
      'funding rates and open interest, liquidation clusters, new listings, on-chain pool stats, bridge quotes',
    tools: [
      'get_funding_rates',
      'get_liquidation_clusters',
      'get_new_listings',
      'get_pool_stats',
      'get_bridge_quote',
    ],
  },
  predictions: {
    about: 'prediction markets: find an event, read its outcomes and odds',
    tools: ['get_prediction_event', 'search_prediction_events'],
  },
  nfts: {
    about: 'NFT collections: rankings, floor, volume, listings and bids',
    tools: ['list_nft_collections', 'get_nft_collection', 'get_nft_book'],
  },
}

const SET_OF_TOOL = new Map<string, ToolSetId>(
  TOOL_SET_IDS.flatMap((id) =>
    TOOL_SETS[id].tools.map((name): [string, ToolSetId] => [name, id]),
  ),
)

/** The set a tool is filed in, or null for one that is always offered. */
export function toolSetOf(toolName: string): ToolSetId | null {
  return SET_OF_TOOL.get(toolName) ?? null
}

/**
 * Everyday tools first, then set by set. A provider caches a request from the
 * top, so what never changes has to come before what may.
 */
export function inSetOrder<T>(tools: Record<string, T>): Record<string, T> {
  const rank = (name: string) => {
    const set = toolSetOf(name)
    return set ? TOOL_SET_IDS.indexOf(set) + 1 : 0
  }
  return Object.fromEntries(
    Object.entries(tools).sort(([a], [b]) => rank(a) - rank(b)),
  )
}

/** OpenAI and Groq refuse a request with more tools than this. */
export const TOOL_LIMIT = 128

/**
 * The tools the model is told about, out of those it can use. Only a
 * conversation that has been everywhere reaches the limit, and there the set
 * that was opened longest ago steps back.
 */
export function describedTools(
  available: ReadonlyArray<string>,
  open: ReadonlySet<ToolSetId>,
): Set<string> {
  const sets = [...open]
  for (;;) {
    const names = available.filter((name) => {
      const set = toolSetOf(name)
      return set === null || sets.includes(set)
    })
    if (names.length <= TOOL_LIMIT || sets.length === 0) return new Set(names)
    sets.shift()
  }
}

// ── What opens a set ─────────────────────────────────────────────────

const SETS_BY_PAGE: Record<string, ToolSetId> = {
  bots: 'scripts',
  indicators: 'scripts',
  workflows: 'automation',
  notifications: 'automation',
}

const SETS_BY_CLASS: Partial<Record<MarketRef['cls'], ToolSetId>> = {
  perp: 'crypto',
  dex: 'crypto',
  memecoin: 'crypto',
  stocks: 'stocks',
  prediction: 'predictions',
  nft: 'nfts',
}

/** The sets for what is on screen right now. */
export function toolSetsOnScreen(
  deps: Pick<AssistantDeps, 'getChart' | 'getWorkbench' | 'registry'>,
): Set<ToolSetId> {
  const sets = new Set<ToolSetId>()
  if (deps.getChart()) sets.add('chart')
  if (deps.getWorkbench()) sets.add('scripts')
  for (const { surfaceId, detail } of deps.registry.getContexts()) {
    if (surfaceId === 'page:workspace') sets.add('boards')
    // The address, which every page and every instrument has.
    if (surfaceId !== 'route' || !detail) continue
    const page = SETS_BY_PAGE[String(detail.page)]
    if (page) sets.add(page)
    const cls =
      SETS_BY_CLASS[
        String(detail.assetClass ?? detail.section) as MarketRef['cls']
      ]
    if (cls) sets.add(cls)
  }
  return sets
}

/** The sets a conversation has already reached into, read off its messages. */
export function toolSetsUsed(
  messages: ReadonlyArray<Pick<UIMessage, 'parts'>>,
): Set<ToolSetId> {
  const sets = new Set<ToolSetId>()
  for (const { parts } of messages) {
    for (const part of parts) {
      if (!part.type.startsWith('tool-')) continue
      const name = part.type.slice('tool-'.length)
      const set = toolSetOf(name)
      if (set) sets.add(set)
      if (name === OPEN_TOOLS && 'output' in part)
        for (const id of readOpened(part.output)) sets.add(id)
    }
  }
  return sets
}

// ── open_tools ───────────────────────────────────────────────────────

export const OPEN_TOOLS = 'open_tools'

/** What `open_tools` answers. Saved with the conversation, so it is small. */
export type OpenToolsOutput = {
  opened: Array<ToolSetId>
  /** Which guides came with it. The model is given their text. */
  guides: Array<string>
  note?: string
}

function readOpened(output: unknown): Array<ToolSetId> {
  const opened = (output as Partial<OpenToolsOutput> | null | undefined)?.opened
  return Array.isArray(opened)
    ? opened.filter((id) => TOOL_SET_IDS.includes(id))
    : []
}

/** The guides `open_tools` has already handed over in a conversation. */
export function guidesHandedOver(
  messages: ReadonlyArray<Pick<UIMessage, 'parts'>>,
): Set<string> {
  const keys = new Set<string>()
  for (const { parts } of messages) {
    for (const part of parts) {
      if (part.type !== `tool-${OPEN_TOOLS}` || !('output' in part)) continue
      const guides = (part.output as Partial<OpenToolsOutput> | null)?.guides
      if (Array.isArray(guides)) for (const key of guides) keys.add(key)
    }
  }
  return keys
}

export function buildOpenToolsTool(opts: {
  open: (sets: Array<ToolSetId>) => OpenToolsOutput
  /** The text behind a guide's key, or null for one that is gone. */
  guideText: (key: string) => string | null
}) {
  return {
    [OPEN_TOOLS]: tool({
      description: [
        'Bring in the tools for a special job. They arrive with your next step and stay for the rest of the conversation, so open a set once, and open several together when a job needs them. The sets:',
        ...TOOL_SET_IDS.map((id) => `- ${id}: ${TOOL_SETS[id].about}.`),
      ].join('\n'),
      inputSchema: z.object({
        sets: z.array(z.enum(TOOL_SET_IDS)).min(1),
      }),
      execute: ({ sets }): OpenToolsOutput => opts.open([...new Set(sets)]),
      // The guides are pages long and never change, so the conversation keeps
      // their names and the model gets their words.
      toModelOutput: ({ output }) => ({
        type: 'text' as const,
        value: [
          output.opened.length > 0
            ? `Ready to use: ${output.opened
                .map((id) => `${id} (${TOOL_SETS[id].tools.join(', ')})`)
                .join('; ')}.`
            : 'Nothing new was opened.',
          ...(output.note ? [output.note] : []),
          ...output.guides.flatMap((key) => opts.guideText(key) ?? []),
        ].join('\n\n'),
      }),
    }),
  }
}
