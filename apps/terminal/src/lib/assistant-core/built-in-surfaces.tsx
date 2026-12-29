// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The surfaces the terminal always has ─────────────────────────────
//
// Three registrations that need no cooperation from any route or pane:
// the address the user is at, the chart they are looking at, and the
// workspace tree they can have boards built into. The first two are
// derivable from above the routed content, so adding the assistant cost
// the routes nothing; the third is not about the screen at all, which is
// why it belongs up here rather than on a board.
//
// The address is worth more than it used to be. Every page that shows one
// record at a time now carries that record's id in a search param, so
// this floor already names the workflow, bot, alert or script on screen
// before any page-specific surface has a chance to mount.
//
// The instrument routes are read the same way. `/{class}/{venue}/{id}`
// carries the asset class, the tape and the id in the address itself, so
// this floor names the exact thing being charted on every one of the five
// classes without any of them cooperating — and, just as importantly, it
// is what the market tools DEFAULT TO. Without it a board whose chart is
// not a candle chart (a prediction event, whose chart is a probability
// chart) left the tools with no instrument at all, and their fallback
// answered about BTC-USDT on okx.
//
// Anything richer than this a page or pane publishes for itself with
// `useAssistantSurface`.

import { useSyncExternalStore } from 'react'
import { useLocation } from '@tanstack/react-router'
import { z } from 'zod'

import { parseMarketRefPath } from '@pairlens/shared/market-ref'

import { useAssistantSurface } from './use-assistant-surface'
import { WorkspaceAuthoringSurface } from './workspace-authoring-surface'
import { CHART_SERVICE_NAME } from './chart-service'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { ChartServiceHandle } from './chart-service'
import type {
  AssistantAction,
  AssistantSuggestion,
  AssistantSurfaceFocus,
} from './types'
import { useChartService } from '@/hooks/use-chart-service'
import { customIndicatorRegistry } from '@/lib/indicators/custom-indicator-registry'
import { normalizePair, normalizeTimeframe } from '@/lib/copilot/tool-deps'
import { TERMINAL_PAGES, pageForPath } from '@/lib/routing/pages'
import { useServiceRegistry } from '@/lib/service-registry-context'

// ── The page ─────────────────────────────────────────────────────────

/**
 * The address, read back through the page table. Every page that shows
 * one thing at a time carries that thing's id in a search param, so this
 * surface can name it — "the Workflows page, workflow wf-42 open" — even
 * before the page's own surface has mounted, and for the pages that never
 * publish one of their own.
 *
 * Lowest rank of anything mounted: a page that describes itself always
 * knows more than its URL does.
 */
/** Model-facing asset-class names. The i18n labels are for humans. */
const CLASS_NAMES: Record<MarketRef['cls'], string> = {
  spot: 'spot crypto',
  perp: 'perpetual futures',
  dex: 'on-chain DEX',
  memecoin: 'launchpad memecoin',
  stocks: 'US equities',
  prediction: 'prediction market',
  nft: 'NFT collection',
}

function RouteSurface() {
  const { pathname, search, searchStr } = useLocation()
  const page = pageForPath(pathname)
  const entry = page ? TERMINAL_PAGES[page] : null
  const href = `${pathname}${searchStr}`

  // The instrument routes are not in the page table — they are not pages,
  // they are addresses of one instrument each — so they are parsed rather
  // than looked up. `?o=` is read alongside, because on a prediction event
  // it names the leg the book, the tape and the ticket are pointed at.
  const ref = page ? null : parseMarketRefPath(pathname)
  const outcome =
    typeof search === 'object' && search !== null
      ? (search as Record<string, unknown>)['o']
      : undefined
  const selectedLeg = typeof outcome === 'string' ? outcome : null

  const target =
    entry?.targetParam && typeof search === 'object' && search !== null
      ? (search as Record<string, unknown>)[entry.targetParam]
      : undefined
  const targetId = typeof target === 'string' ? target : null

  useAssistantSurface({
    id: 'route',
    getPriority: () => -100,
    revision: href,
    getContext: () => {
      if (ref) {
        const leg = selectedLeg
          ? ` The selected outcome is "${selectedLeg}" — that is the leg with a book, a tape and a ticket.`
          : ''
        return {
          summary: `The user is on the ${CLASS_NAMES[ref.cls]} terminal for "${ref.id}" on ${ref.market} (${href}).${leg}`,
          detail: {
            url: href,
            assetClass: ref.cls,
            venue: ref.market,
            instrument: ref.id,
            ...(selectedLeg ? { selectedOutcome: selectedLeg } : {}),
          },
        }
      }
      if (!entry) return { summary: `The user is at ${href}.` }
      const naming =
        targetId && entry.targetNoun
          ? ` The address names the ${entry.targetNoun} "${targetId}", which is the one they are looking at.`
          : ''
      return {
        summary: `The user is on ${entry.screen} (${href}).${naming}`,
        detail: {
          url: href,
          page,
          ...(targetId && entry.targetParam
            ? { [entry.targetParam]: targetId }
            : {}),
        },
      }
    },
    // The floor under every instrument route. A prediction desk or a chart
    // pane outranks it and names something more precise; with neither
    // mounted this is still a real venue and a real id, which is the whole
    // difference between reading the market the user is on and guessing.
    getFocus: (): AssistantSurfaceFocus | null =>
      ref ? { market: ref.market, pair: selectedLeg ?? ref.id } : null,
    getSuggestion: (): AssistantSuggestion | null =>
      entry ? { key: `assistantDock.suggest.${entry.suggestion}` } : null,
  })

  return null
}

// ── The chart ────────────────────────────────────────────────────────

/** The script-defined indicators this chart can render, title → type. */
function customIndicatorEntries(): Array<{ title: string; type: string }> {
  return customIndicatorRegistry
    .getAll()
    .map((entry) => ({ title: entry.descriptor.meta.title, type: entry.type }))
}

const subscribeToCustomIndicators = (onChange: () => void) =>
  customIndicatorRegistry.subscribe(onChange)
const getCustomIndicatorsVersion = () => customIndicatorRegistry.getVersion()

const chartName = ({ pair, market, timeframe }: ChartServiceHandle) =>
  `${pair} on ${market}, ${timeframe}`

/** On a board with several charts, the chart tools work on one of them. */
function chartAction(all: () => Array<ChartServiceHandle>): AssistantAction {
  return {
    name: 'use_chart',
    description:
      'Choose which of the open charts the chart tools work on, on a board with more than one. Every tool that reads or changes a chart (indicators, drawings, timeframe, chart type) acts on the chart in use. To do the same on several charts, call this before each one.',
    inputSchema: z.object({
      pair: z.string().describe('The pair of an open chart, e.g. ETH-USDT'),
      timeframe: z
        .string()
        .optional()
        .describe('Only needed when two open charts show the same pair.'),
    }),
    execute: ({ pair, timeframe }: { pair: string; timeframe?: string }) => {
      const open = all()
      const wanted = normalizePair(pair)
      const interval = timeframe && (normalizeTimeframe(timeframe) ?? timeframe)
      const chart = open.find(
        (one) =>
          normalizePair(one.pair) === wanted &&
          (!interval || one.timeframe === interval),
      )
      if (!chart?.bringToFront) {
        return {
          error: `No open chart shows that. The open charts are: ${open.map(chartName).join('; ')}.`,
        }
      }
      chart.bringToFront()
      return { inUse: chartName(chart) }
    },
  }
}

function ChartSurface() {
  const chart = useChartService()
  const services = useServiceRegistry()
  const all = () => services.getAll<ChartServiceHandle>(CHART_SERVICE_NAME)
  // Read when asked: one of the others can close without this hearing of it.
  const others = () => all().filter((one) => one !== chart)
  const useChart = chartAction(all)
  // The user's Python indicators are addable by name, but `custom:<provider>:
  // <scriptId>` is a machine string nothing else hands the assistant. Publish
  // the titles with the types so it can name one it just wrote. Folded into
  // the revision because the registry changes while this stays mounted —
  // saving a script in the workbench is exactly that case.
  const customIndicatorsVersion = useSyncExternalStore(
    subscribeToCustomIndicators,
    getCustomIndicatorsVersion,
    getCustomIndicatorsVersion,
  )
  const revision = chart
    ? `${chart.market}:${chart.pair}:${chart.timeframe}:${customIndicatorsVersion}`
    : 'none'

  useAssistantSurface({
    id: 'chart',
    // Above the page, below anything a pane publishes about itself: the
    // chart is usually what "this" means, but not always.
    getPriority: () => (chart ? 50 : -1000),
    revision,
    getContext: () => {
      if (!chart) return null
      const snapshot = chart.getSnapshot?.()
      const custom = customIndicatorEntries()
      const rest = others()
      return {
        summary: `A chart is open showing ${chart.pair} on ${chart.market}, ${chart.timeframe} candles.${
          rest.length > 0
            ? ` It is the one in use of ${rest.length + 1} on this board: the chart tools work on it, and use_chart changes to another. The others: ${rest.map(chartName).join('; ')}.`
            : ''
        }`,
        detail: snapshot
          ? {
              chartType: snapshot.chartType,
              priceScale: snapshot.priceScaleMode,
              indicators: snapshot.indicators?.map(
                (indicator) => indicator.type,
              ),
              ...(custom.length > 0
                ? { customIndicatorsAvailable: custom }
                : {}),
              drawings: snapshot.drawings?.length ?? 0,
              compareSymbols: snapshot.compareSymbols,
            }
          : undefined,
      }
    },
    getActions: () => (others().length > 0 ? [useChart] : []),
    // A mounted candle chart IS the instrument, so it outranks the address
    // it sits on: the address of a prediction event names the question,
    // and only the chart knows which leg is being streamed.
    getFocus: (): AssistantSurfaceFocus | null =>
      chart
        ? {
            market: chart.market,
            pair: chart.pair,
            timeframe: chart.timeframe,
          }
        : null,
    getSuggestion: (): AssistantSuggestion | null =>
      chart
        ? {
            key: 'assistantDock.suggest.chart',
            values: { pair: chart.pair.replace('-', '/') },
          }
        : null,
  })

  return null
}

/** Mounted once by the provider. Renders nothing. */
export function BuiltInAssistantSurfaces() {
  return (
    <>
      <RouteSurface />
      <ChartSurface />
      <WorkspaceAuthoringSurface />
    </>
  )
}
