// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an outside agent may do here, in the five steps a person switches on.
 *
 * The tools are the assistant's own. This file decides which of them somebody
 * else's agent gets, and under which switch. A tool that is in neither list is
 * not offered, and `permits.test.ts` fails until it is filed, so a new tool of
 * the assistant never becomes one of a stranger's by itself.
 */

export const PERMITS = [
  'look',
  'accounts',
  'screen',
  'build',
  'orders',
] as const
export type Permit = (typeof PERMITS)[number]

/** Always on: an agent that may not even look has nothing to connect for. */
export const ALWAYS: Permit = 'look'

/** What a new agent starts with. The rest is the person's to switch on. */
export const FIRST_PERMITS: ReadonlyArray<Permit> = ['look', 'screen']

export const TOOLS: Record<Permit, ReadonlyArray<string>> = {
  /** Markets and news, and what is on the screen. Changes nothing. */
  look: [
    'get_screen',
    'get_market_snapshot',
    'get_candles',
    'get_ticker',
    'get_signals',
    'get_orderbook',
    'get_recent_trades',
    'get_multi_timeframe',
    'compare_pairs',
    'list_markets',
    'search_instruments',
    'get_top_coins',
    'get_new_listings',
    'get_news',
    'get_fear_greed',
    'get_economic_calendar',
    'get_asset_overview',
    'get_company_fundamentals',
    'get_earnings_calendar',
    'get_ipo_calendar',
    'get_insider_activity',
    'get_market_session',
    'get_funding_rates',
    'get_liquidation_clusters',
    'get_pool_stats',
    'get_bridge_quote',
    'search_prediction_events',
    'get_prediction_event',
    'list_nft_collections',
    'get_nft_collection',
    'get_nft_book',
    'get_watchlist',
    'read_research',
    'get_chart_state',
    'get_chart_indicators',
    'get_chart_drawings',
    'take_screenshot',
  ],
  /** What the person holds and has done. */
  accounts: [
    'get_portfolio',
    'get_open_orders',
    'get_risk_limits',
    'get_account_settings',
    'get_trade_journal',
  ],
  /** Moves what the person is looking at. */
  screen: [
    'open_instrument',
    'navigate_to',
    'switch_pair',
    'switch_market',
    'set_timeframe',
    'set_chart_type',
    'set_price_scale',
    'add_indicator',
    'update_indicator',
    'remove_indicator',
    'remove_all_indicators',
    'draw_horizontal_line',
    'draw_vertical_line',
    'draw_trendline',
    'draw_rectangle',
    'draw_circle',
    'draw_fibonacci',
    'annotate_chart',
    'draw_entry_price',
    'draw_stop_loss',
    'draw_take_profit',
    'remove_drawing',
    'clear_drawings',
    'undo',
    'redo',
    'fit_content',
    'scroll_to_latest',
    'add_compare_symbol',
    'remove_compare_symbol',
    'start_replay',
    'exit_replay',
    'add_to_watchlist',
    'remove_from_watchlist',
    'use_screen_action',
  ],
  /** Makes things that stay. A bot it makes is on paper and switched off. */
  build: [
    'list_scripts',
    'get_script',
    'create_script',
    'update_script',
    'delete_file',
    'validate_script',
    'run_backtest',
    'get_sdk_reference',
    'list_venues',
    'set_preview_target',
    'list_bots',
    'get_bot',
    'create_bot',
    'update_bot',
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
    'create_price_alert',
    'get_price_alerts',
    'remove_price_alert',
    'add_journal_entry',
  ],
  /** Each waits for the person, unless they said it need not (`orders.ts`). */
  orders: ['place_order', 'cancel_order', 'check_order'],
}

/** Tools the assistant has and an outside agent does not, and why. */
export const NOT_OFFERED: Record<string, string> = {
  web_search: 'It has a search of its own. This one is paid by the user.',
  deep_research: 'Runs for minutes on the AI the user pays for.',
  ask_user: 'It asks where it is talking to the user, and not here.',
  schedule_check: 'Wakes the assistant up, not the agent.',
  wait: 'It can wait without holding a request open.',
  highlight_ui: 'Lights up when the assistant names it in its answer.',
}

/**
 * What a board offers while it is open (`get_screen` lists it). Anything that
 * is not here is not offered: the page of a website a panel shows, and what the
 * assistant asks the user about first, such as deleting a workspace.
 */
const SCREEN_ACTIONS: ReadonlySet<string> = new Set([
  'list_pane_types',
  'list_workspaces',
  'get_workspace',
  'create_workspace',
  'update_workspace',
  'create_workspace_folder',
  'open_workspace',
  'list_workspace_templates',
  'create_workspace_from_template',
  'list_workspace_panes',
  'add_pane',
  'set_pane_pair',
  'remove_pane',
  'save_current_workspace',
  'use_chart',
])

export function isScreenAction(action: {
  name: string
  needsApproval?: boolean
}): boolean {
  return SCREEN_ACTIONS.has(action.name) && action.needsApproval !== true
}

const PERMIT_OF = new Map(
  PERMITS.flatMap((permit) => TOOLS[permit].map((name) => [name, permit])),
)

export function permitOf(tool: string): Permit | null {
  return PERMIT_OF.get(tool) ?? null
}

/** The tools of these permits, always in the same order. */
export function toolsFor(permits: ReadonlyArray<Permit>): Array<string> {
  return PERMITS.filter((permit) => permits.includes(permit)).flatMap(
    (permit) => TOOLS[permit],
  )
}

export function readPermits(value: unknown): Array<Permit> {
  const given = Array.isArray(value) ? value : []
  return PERMITS.filter((permit) => permit === ALWAYS || given.includes(permit))
}
