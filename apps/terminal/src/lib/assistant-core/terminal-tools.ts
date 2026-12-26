// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Tools that only a terminal-wide assistant can have ───────────────
//
// Navigation, a read of the current screen, and the research report
// that used to be a pane of its own. None of these made sense for a
// chat pinned inside one pane; all of them are obvious once the
// assistant lives above the whole terminal.

import { tool } from 'ai'
import { z } from 'zod'

import {
  INSTRUMENT_CLASSES,
  marketRefToPath,
  normalizeInstrumentClass,
  normalizeInstrumentId,
} from '@pairlens/shared/market-ref'

import type { AssistantDeps } from './tool-deps'
import type { TerminalPageId } from '@/lib/routing/pages'
import {
  TERMINAL_PAGES,
  TERMINAL_PAGE_IDS,
  pageLink,
} from '@/lib/routing/pages'
import { runResearch } from '@/lib/research/run-research'
import { findSubject } from '@/lib/research/subject'
import { storedTraderNotes } from '@/lib/ai/trader-notes'
import { track } from '@/lib/analytics-events'
import {
  SHELL_SPOTLIGHT_ID,
  listSpotlightTargets,
  requestPendingSpotlight,
  useAiSpotlightStore,
} from '@/stores/ai-spotlight-store'
import { useResearchProgress } from '@/stores/research-progress-store'

// ── Navigation ───────────────────────────────────────────────────────

/**
 * The page menu is a closed list on purpose: a free-form path would let
 * the model invent routes that 404, and the whole point of navigating is
 * that the user lands somewhere real.
 *
 * `target` is what makes it worth calling twice. Every page that shows
 * one thing at a time takes an id — a workflow, a bot, an alert, a
 * script, a Discovery section — so the assistant can open the exact
 * thing it just talked about rather than dropping the user on a list and
 * asking them to find it again.
 */
const PAGE_LIST = TERMINAL_PAGE_IDS.map((id) => {
  const page = TERMINAL_PAGES[id]
  const target = page.targetLabel ? `, target = ${page.targetLabel}` : ''
  return `${id} (${page.label}${target})`
}).join('; ')

export function buildNavigationTools(deps: AssistantDeps) {
  return {
    navigate_to: tool({
      description: `Take the user to a page of the terminal, optionally opening one specific thing on it. Use this when acting somewhere else is clearer than describing it, or when the user asks to go somewhere. Available pages: ${PAGE_LIST}. To put an instrument on screen instead, use open_instrument (any asset class) or switch_pair (a crypto pair on the current board).`,
      inputSchema: z.object({
        page: z
          .enum(TERMINAL_PAGE_IDS as [TerminalPageId, ...Array<TerminalPageId>])
          .describe('Which page to open'),
        target: z
          .string()
          .optional()
          .describe(
            'The id of the thing to open on that page. See the target note for each page above. Omit to open the page itself.',
          ),
      }),
      execute: ({ page, target }) => {
        const path = pageLink(page, target)
        // Whether a target actually landed, not whether one was passed:
        // an unusable id is dropped, and counting it would report a
        // precision the user never got.
        const opened = path.includes('=') ? (target ?? null) : null
        deps.navigate(path)
        // The screen just changed under someone who was reading it. The
        // ground lights up so the change is attributable: it says the
        // assistant did this, rather than leaving the user to wonder
        // what they clicked. Pending, because the page being navigated
        // to has not mounted its own targets yet.
        requestPendingSpotlight(SHELL_SPOTLIGHT_ID)
        track('assistant_navigated', { page, with_target: opened !== null })
        return {
          navigatedTo: path,
          openedTarget: opened,
          note: 'The user is now on this page, and the page lit up in your colour to show you opened it. Name it in your reply as a link to #show/shell, for example [Bots](#show/shell). Actions that page offers become available on your next turn, as do its highlight targets.',
        }
      },
    }),

    open_instrument: tool({
      description:
        'Put ANY instrument on screen, on any asset class: a spot pair, a perpetual contract, an on-chain token, a US equity, or a prediction-market event. The address of an instrument is its class, its venue and its id together, so all three are required. That is what makes this work where switch_pair (crypto pairs, resolved by symbol shape) cannot. Ids come from search_instruments, search_prediction_events or get_prediction_event.',
      inputSchema: z.object({
        assetClass: z
          .enum(INSTRUMENT_CLASSES as unknown as [string, ...Array<string>])
          .describe(
            'spot (crypto spot), perp (perpetual futures), dex (on-chain token), stocks (US equities), prediction (event contracts)',
          ),
        venue: z
          .string()
          .describe(
            'Venue market id: okx, binance, alpaca, polymarket, kalshi, base, binance-futures…',
          ),
        id: z
          .string()
          .describe(
            'The instrument id in its class\u2019s own grammar: BTC-USDT (spot), BTC-USDT-USDT (perp), 0xabc…-USD (dex), AAPL (stocks), the event id (prediction).',
          ),
        outcome: z
          .string()
          .optional()
          .describe(
            'Prediction events only: the outcome pairKey to point the book, the tape and the ticket at. Omit to open the favourite.',
          ),
      }),
      execute: ({ assetClass, venue, id, outcome }) => {
        const cls = normalizeInstrumentClass(assetClass)
        const market = venue.trim().toLowerCase()
        if (!cls || market === '' || id.trim() === '') {
          return {
            error:
              'An instrument address needs a known class, a venue and an id.',
            classes: INSTRUMENT_CLASSES,
          }
        }
        const path = marketRefToPath({
          cls,
          market,
          id: normalizeInstrumentId(cls, id),
        })
        // The leg rides as a search param rather than a path segment: it is a
        // selection inside the event, not part of its identity, and every
        // other class ignores it.
        const to =
          cls === 'prediction' && outcome?.trim()
            ? `${path}?o=${encodeURIComponent(outcome.trim())}`
            : path
        deps.navigate(to)
        requestPendingSpotlight(SHELL_SPOTLIGHT_ID)
        // Our own class id, never the instrument: which asset classes the
        // assistant actually opens is the question, and an id here would be
        // a symbol the user is trading.
        track('assistant_navigated', {
          page: `instrument:${cls}`,
          with_target: true,
        })
        return {
          navigatedTo: to,
          assetClass: cls,
          venue: market,
          instrument: id,
          note: 'The instrument is on screen, and the page lit up in your colour to show you opened it. Name it in your reply as a link to #show/shell. Its board mounts on your next turn, and so do the tools and context that come with it. Read get_screen then if you need what it is showing.',
        }
      },
    }),

    highlight_ui: tool({
      description:
        'Light up part of the terminal for a few seconds, to show the user WHERE something you just did landed. Use it right after acting somewhere they may not be looking: adding indicators to a chart, writing a script, opening a record. Then say what you did, and in that sentence write the name of the place as a link to #show/ and its id, for example "It is under the candles on your [chart](#show/pane:chart)". It lights up as the user reads that word, and pressing the word shows it again. Do not use it to decorate an answer that changed nothing, and do not point at the same thing twice in a row. Call get_screen if you are unsure what is on screen.',
      inputSchema: z.object({
        target: z
          .string()
          .describe(
            'Id of the thing to light up. Use the exact id from the list this tool returns when it fails, from get_screen, or a pane id like "pane:chart". "shell" is the whole terminal and is always available.',
          ),
      }),
      execute: ({ target }) => {
        // A live list rather than a zod enum on purpose. The tool set is
        // fixed for the whole run, but the model navigates mid-run — the
        // "show me the script" case opens the workbench and then points
        // at an editor that did not exist when the run started. An enum
        // frozen at turn start would reject exactly the call that
        // matters most.
        const landed = useAiSpotlightStore.getState().point(target)
        track('assistant_highlighted', { target, landed })

        if (!landed) {
          const available = listSpotlightTargets()
          return {
            error: `Nothing called '${target}' is on screen, so nothing was lit up.`,
            availableTargets: available.map((entry) => ({
              id: entry.id,
              name: entry.label,
              what: entry.description,
            })),
            note: available.length
              ? 'Pick one of these, or navigate first and try again.'
              : 'Nothing is offering a highlight target right now. Move on without pointing.',
          }
        }

        return {
          highlighted: target,
          note: `It lights up when your reply names it. Tell the user what changed there, and write the name of the place as a link: [its name](#show/${target}).`,
        }
      },
    }),

    get_screen: tool({
      description:
        'Read what the user is currently looking at: the exact page and which record is open on it, which panes are mounted, what each is showing, which screen-specific actions are available, and what can be pointed at with highlight_ui. Use it when the user says "this", "here" or "what I am looking at" and the answer is not already obvious. The detail carries real ids, so follow up with get_workflow, get_alert, get_bot or get_script to read the record itself.',
      inputSchema: z.object({}),
      execute: () => {
        const contexts = deps.registry.getContexts()
        if (contexts.length === 0) {
          return {
            surfaces: [],
            note: 'Nothing is reporting a context right now.',
          }
        }
        return {
          surfaces: contexts.map((context) => ({
            id: context.surfaceId,
            showing: context.summary,
            detail: context.detail ?? null,
          })),
          availableActions: deps.registry.getActions().map((a) => a.name),
          // What can be pointed at, listed here rather than in a tool of
          // its own: whether to point is a question about the screen,
          // and this is already the tool that answers those.
          highlightTargets: listSpotlightTargets().map((entry) => ({
            id: entry.id,
            name: entry.label,
            what: entry.description,
          })),
        }
      },
    }),
  }
}

// ── Research ─────────────────────────────────────────────────────────

export function buildResearchTools(deps: AssistantDeps) {
  return {
    deep_research: tool({
      description:
        'Write a full research report on one instrument of any kind: a crypto pair, a perpetual, a token or memecoin, a US stock, a prediction event or an NFT collection. It reads the market here (chart, book, funding, pool, company figures, event outcomes, whatever that kind has), searches the web, follows up on what is missing, and writes it up with its sources. It takes one to three minutes and many more tokens than an answer. Use it for "research X" or "give me a full write-up"; for a quick read use get_market_snapshot instead.',
      inputSchema: z.object({
        market: z
          .string()
          .optional()
          .describe(
            'Venue id, e.g. okx, alpaca, jupiter, polymarket. For an NFT collection, its chain. Defaults to the one on screen.',
          ),
        pair: z
          .string()
          .optional()
          .describe(
            'The instrument, spelled the way open_instrument takes it: BTC-USDT, BTC-USDT-USDT, AAPL, a token address with its quote, an event id. Defaults to the one on screen.',
          ),
        assetClass: z
          .enum(INSTRUMENT_CLASSES as unknown as [string, ...Array<string>])
          .optional()
          .describe('What kind of instrument it is, when you know.'),
        question: z
          .string()
          .max(400)
          .optional()
          .describe(
            'What the user wants to know above all, in their own words. Leave it out when they asked for a report in general.',
          ),
        language: z
          .string()
          .max(40)
          .optional()
          .describe(
            'The language the user writes in, by its English name, e.g. Spanish.',
          ),
      }),
      execute: async (args, { abortSignal, toolCallId }) => {
        const subject = findSubject(deps, args)
        if (!subject)
          return {
            error:
              'No instrument named and none on screen. Ask which one, or find it with search_instruments.',
          }
        const steps = useResearchProgress.getState()
        const started = Date.now()
        const finished = (outcome: 'success' | 'error', found: number) =>
          track('research_run_completed', {
            outcome,
            asset_class: subject.cls,
            sources: found,
            asked: Boolean(args.question),
            duration_ms: Date.now() - started,
          })
        try {
          const { name, report, sources } = await runResearch({
            deps,
            subject,
            question: args.question,
            language: args.language,
            howITrade: deps.fromNothing ? '' : storedTraderNotes().trade,
            onStep: (step) => steps.reach(toolCallId, step),
            onUsage: deps.onUsage,
            abortSignal,
          })
          finished('success', sources.length)
          return {
            market: subject.market,
            // What has a chart, for the one in the report.
            pair: subject.leg ?? subject.id,
            assetClass: subject.cls,
            name,
            report,
            sources,
            note: 'The user sees the report itself as a card above your answer, so do not repeat it. Give them the verdict, the reason, and what would prove it wrong, in a few sentences, and cite the sources you use.',
          }
        } catch (error) {
          if (!abortSignal?.aborted) finished('error', 0)
          return {
            error: error instanceof Error ? error.message : String(error),
          }
        } finally {
          steps.done(toolCallId)
        }
      },
    }),
  }
}
