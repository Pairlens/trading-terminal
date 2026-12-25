// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Domain guides for the system prompt ──────────────────────────────
//
// What the model has to know before it writes a graph or a script, and
// could not work out from the tool schemas alone. Carried over from the
// builder chats that used to own them.
//
// A guide comes with the tools it explains (see tool-sets.ts): in the turn
// whose screen brought them in, or in the answer of `open_tools`. Never in
// the system prompt, which has to stay the same for a provider to cache it.
// The Python SDK guide is an order of magnitude longer than the rest and
// only comes when the workbench is open; everywhere else the model reaches
// it through the get_sdk_reference tool.
//
// Note on style: these strings shape the model's own prose, so they are
// written the way we want it to write. No dashes for punctuation.

import type { ToolSetId } from './tool-sets'
import { SDK_GUIDE_CORE } from '@/lib/assistant/sdk-guide'

const WORKFLOW_GUIDE = [
  '## What a workflow is',
  'A workflow is an order plan the USER runs from the trade panel. The step with id "trigger" carries the side, size, pair and market they set there and places NOTHING itself. So a plan that opens a trade starts with a market-order step whose side is "inherit", and its take profits, stop losses and "opposite" orders hang off that step, never off the trigger. A limit order does not count as the opening order for an exit: the exit would be sent before it fills. So workflows are brackets, ladders, scale-outs and timed follow-ups, never price watchers. A rule that should fire on its own is an alert, and belongs on the Notifications page.',
  '- Steps come from the installed plugins. Call get_step_reference first, then build each step by copying its `defaults` object and changing only the keys you mean to change. Type ids and config keys are exact, and they are NOT the display labels ("Close %" is the label, `sizePercent` is the key). Inventing either is how a graph ends up invalid.',
  '- Sizes are usually percentages, which is what makes one workflow work at any order size: an order takes its share of the ticket, an exit closes its share of what the market order before it sent. Nothing cancels one exit when another fills, so tell the user to cancel the one left over.',
  '- Write the whole graph in one update_workflow call: it replaces steps and edges wholesale, so include everything you want to keep, trigger included.',
  '- Read the validation you get back. "Must have a trigger step", a dangling edge or a cycle means the graph is not runnable, and fixing it is your job rather than the user’s. When a step fails validation the result carries that step type’s `expectedConfig`: use it and fix the call, rather than trying another spelling.',
  '- A workflow you build lands as an uncommitted draft. The user reviews and commits it. Say so instead of implying it is live.',
].join('\n')

const NOTIFICATION_GUIDE = [
  '## What an alert is',
  'An alert watches a pair and tells the user something happened. There are two shapes, and picking the right one matters more than anything else you do here:',
  '- create_simple_alert covers a price level and a percent move, arms itself on creation, and needs no canvas. Almost every request is one of these two. Use it.',
  '- create_alert_flow is for what the simple form cannot say: a condition, a non-price event (an order filling, a signal, a candle close), or a channel like a webhook. It costs the user a graph to maintain, so only reach for it when they need it.',
  '- Every flow needs at least one event step and at least one channel step, and a rule with no binding watches nothing. Bind it with bind_alert.',
  '- Build each step by copying its `defaults` from get_alert_step_reference and changing only what you mean to change. Config keys are exact and are not the display labels. When validation rejects a step, the result carries that type’s `expectedConfig`, so fix the call rather than guessing another spelling.',
  '- Delivery: in-app and OS notifications are safe defaults. Never switch on Telegram unless the user asks for it and has already connected a bot token, and never invent a webhook URL.',
  '- Cooldowns exist so one piece of news is not forty notifications. Simple alerts get a sensible one automatically; say what it is when it matters.',
].join('\n')

/** The pointer that stands in for the full SDK guide off the workbench. */
const SCRIPT_GUIDE_POINTER = [
  '## Writing indicators and strategies',
  'Scripts are real Python, run locally in a Pyodide worker, exporting `meta = indicator(...)` or `strategy(...)` plus a `compute(ctx)`. Before writing or editing one, call get_sdk_reference for the topic you need (declarations, signals, context, library, examples, bots). Do not write a script from memory of another platform: the declarations are specific to Pairlens and a wrong one fails at import.',
  'create_script and update_script validate and re-run the preview for you, and hand back the traceback when it fails. Fix your own tracebacks rather than handing a broken draft to the user.',
].join('\n')

// ── Which guide goes with which tools ────────────────────────────────

const GUIDES = {
  automation: `${WORKFLOW_GUIDE}\n\n${NOTIFICATION_GUIDE}`,
  scripts: SCRIPT_GUIDE_POINTER,
  workbench: SDK_GUIDE_CORE,
} as const

export type GuideKey = keyof typeof GUIDES

export function guideText(key: string): string | null {
  return Object.hasOwn(GUIDES, key) ? GUIDES[key as GuideKey] : null
}

/** What the model has to have read before it uses these sets. */
export function guidesFor(
  sets: Iterable<ToolSetId>,
  workbenchOpen: boolean,
): Array<GuideKey> {
  const keys: Array<GuideKey> = []
  for (const set of sets) {
    if (set === 'automation') keys.push('automation')
    if (set === 'scripts') keys.push(workbenchOpen ? 'workbench' : 'scripts')
  }
  return keys
}
