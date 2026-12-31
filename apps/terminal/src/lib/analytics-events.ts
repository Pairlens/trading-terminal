// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Typed product-event taxonomy for the opt-in PostHog integration.
//
// Every product event the terminal emits is declared here, with the exact
// property set it is allowed to carry. Call sites use `track()` instead of
// `captureEvent()` directly so an event can't grow an undeclared property
// without touching this file — which is where the privacy review happens.
//
// Privacy rules (enforced by this schema, reviewed on every addition):
// - No PII: no emails, names, IPs, or free-text the user typed.
// - No financial exposure: no order sizes, prices, notionals, balances,
//   P&L, or wallet addresses. Trade events answer "did trading happen and
//   did it work", never "what position does this user hold".
// - Trade events deliberately omit the instrument symbol: which markets are
//   popular is measured from browsing events (pair switches, watchlists),
//   not from a per-user record of executed trades.
// - Identifiers are fine when they name OUR product surface (plugin ids,
//   venue ids, theme ids, workflow step types) — they describe the product,
//   not the person.

import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { AgentApp } from '@/lib/agents/connected'
import type { Lasts } from '@/lib/orders/standing-ok'
import type { LockReason } from '@/lib/security/lock-config'
import type {
  SignInCheckFailure,
  SignInCheckMode,
} from '@/lib/sign-in-check/config'
import { captureEvent } from '@/lib/analytics'
import { recordGrowthSignal } from '@/lib/growth/engagement'

/**
 * Which kind of vault protector answered. The kind only — never how many are
 * enrolled, which would describe how hard the vault is to open.
 */
export type VaultProtectorKind = 'password' | 'passkey' | 'biometric'

/** How an AI provider's credential arrived. */
export type AiConnectMethod = 'key' | 'oauth' | 'local'

/** Where the connect prompt was met. Names our own surfaces only. */
export type AiConnectSurface =
  'dock' | 'mobile' | 'settings' | 'header' | 'research'

/** Our own reading of why a provider refused a request. */
export type AiProviderErrorKind =
  | 'auth'
  | 'quota'
  | 'rate-limit'
  | 'model'
  | 'network'
  /** A ChatGPT plan, or this app's share of it, is used up for now. */
  | 'plan-limit'
  /** The ChatGPT account may not use its plan in other apps. */
  | 'plan-ineligible'
  /** The stored sign-in has ended. Only signing in again helps. */
  | 'signed-out'
  | 'unknown'

/** Coarse trading mode — never mixes with amounts. */
export type TradeMode = 'paper' | 'live'

/**
 * Where a run of a script was asked for: the big button on the chart before the
 * first one, the one on it after an edit, the top bar, the keys, or the
 * assistant. `self` is a picture that drew itself: a template, a script that
 * ran before, another pair.
 */
export type RunFrom =
  'chart' | 'edited' | 'bar' | 'keys' | 'deploy' | 'assistant' | 'self'

/** How the user reached the assistant. Names our own affordances only. */
export type AssistantOpenSource = 'orb' | 'shortcut' | 'palette'

/** Where an order originated: manual panel (`order_key` when a key pressed its
 * button), copilot proposal, workflow, the
 * prediction basket (one submission fans out to one order per leg), a launchpad
 * column's quick buy, or an outside agent, asked about on a card or allowed to
 * go ahead. */
export type TradeSource =
  | 'trade_panel'
  | 'order_key'
  | 'copilot'
  | 'workflow'
  | 'basket'
  | 'memecoin_board'
  | 'agent'

/** Which lane a DEX swap was sent through. Names our own control, never an
 * amount: the tip and the fee cap stay out. */
export type TradeMevLane = 'off' | 'reduced' | 'secure'

/** Which layout surface — never a user-assigned workspace name or id. */
export type WorkspaceKind = 'pair' | 'discovery' | 'custom'

export type TradeFailReason =
  | 'rejected'
  | 'network'
  | 'auth'
  | 'guardrail'
  /** The credential vault was sealed — distinct from `auth`, which means the
   * venue rejected a key we could actually read. */
  | 'vault-sealed'
  /** The profile was not Trading-ready (no declared country, or the
   * acknowledgments not accepted at the current version). */
  | 'setup-required'
  /** The venue may not be used in the country the profile declared. */
  | 'venue-closed'
  | 'unknown'

/** Shared shape of the trade-funnel events. Deliberately excludes the pair
 * symbol and everything sized in money. */
export interface TradeEventProps {
  venue: string
  venue_kind: 'cex' | 'dex' | 'broker'
  side: 'buy' | 'sell'
  order_type: string
  mode: TradeMode
  source: TradeSource
  /** DEX swaps only: which lane the preset chose. Answers "does anyone use
   * the private lane", which decides whether the Jito path is worth keeping. */
  mev?: TradeMevLane
}

export interface AnalyticsEvents {
  // ── Trading funnel ────────────────────────────────────────────────
  /** An order reached the guarded submission path. */
  trade_submitted: TradeEventProps
  /** The venue accepted the order. */
  trade_executed: TradeEventProps
  /** The submission failed. `reason` is a coarse category, never an exchange
   * error string (those can echo sizes/balances). */
  trade_failed: TradeEventProps & { reason: TradeFailReason }
  order_cancelled: { venue: string }
  /** The question before the first order by key, and what was answered. */
  order_keys_asked: { from: 'key' | 'settings'; turned_on: boolean }
  /** Somebody who had the keys switched them off again. */
  order_keys_off: Record<string, never>
  /** Copilot proposed a trade via confirm card and the user decided. */
  trade_proposal_decided: {
    decision: 'accepted' | 'rejected'
    mode: TradeMode
    /** Standing consent executed the proposal without a click. */
    auto_approved: boolean
    /** Consent covered it, but the conversation had read the web, so it waited. */
    grant_paused: boolean
    /** What they allowed from here on. Says which of the four people pick. */
    allowed: 'once' | Lasts
  }

  // ── Agents from outside (lib/agents) ──────────────────────────────
  /** An AI agent was connected. `may` lists our own switches, comma separated:
   * which of them people turn on decides what the server offers next. */
  agent_connected: { app: AgentApp; may: string }
  agent_disconnected: { app: AgentApp }
  /** Its first call, or the first after ten quiet minutes. Says whether a
   * connected agent is used at all. Never which tool, nor its input. */
  agent_started: { app: AgentApp; first: boolean }
  /** How an order it asked for ended. `mode` is null when nobody chose one. */
  agent_order_decided: {
    app: AgentApp
    kind: 'place' | 'cancel'
    outcome: 'done' | 'refused' | 'dismissed' | 'expired' | 'withdrawn'
    mode: TradeMode | null
    /** It went without a tap, because that was allowed for so long. Null when
     * somebody was asked. */
    allowed: Lasts | null
  }
  /** Somebody let an agent place orders without asking, on the card of one or
   * in Settings. Says whether anybody wants that, and for how long. */
  agent_trades_alone: {
    app: AgentApp
    mode: TradeMode
    lasts: Lasts
    from: 'card' | 'settings'
  }

  // ── Market exploration ────────────────────────────────────────────
  /** Active market changed. Symbols are public instrument names. */
  pair_opened: { venue: string; asset_class: string; pair: string }
  /**
   * A venue was picked while a chart of ANOTHER asset class was on screen, and
   * what came of it: `moved` means the instrument had a counterpart on that
   * venue and the whole page followed (spot BTC-USDT to a perpetual, or back),
   * `stranded` means it had none and the chart stayed put behind a message.
   *
   * The question it answers: whether crossing asset classes is a path anyone
   * takes, from which surface, and how often it dead-ends. The venue dropdown
   * only OFFERS venues that can take the instrument, so it never strands; a
   * high stranded rate from `search` says the omni search's venue rows should
   * name what they trade before the click rather than after it.
   *
   * `source` names every surface that can cross the line, not only the venue
   * ones the event is named after: the pair pickers offer the same asset under
   * its other class too, and a single event is what lets "did anyone use the
   * new row" be answered against the path that already existed.
   *
   * `asset_class` is the class the instrument ends up in (or the venue's own,
   * when it went nowhere), never the chart's previous one.
   */
  venue_class_switched: {
    venue: string
    asset_class: string
    outcome: 'moved' | 'stranded'
    source:
      | 'search'
      | 'picker'
      | 'mobile-picker'
      | 'pair-picker'
      | 'mobile-pair-picker'
  }
  /**
   * Which answer of a prediction event the user pointed the ticket at, and how
   * they got there.
   *
   * The question this change raises and nothing else can answer: a prediction
   * pair is now the event, opening on its favourite, so does anyone actually
   * move off that default? If almost nobody does, the field strip and the
   * ladder's chips are decoration and the board should give their space to the
   * chart. `rank` is the answer's position in the field by probability, which
   * separates "flipped to the other side of a binary" from "went shopping in
   * the tail of a hundred-runner race". No outcome label and no event id: the
   * question a user is trading is theirs.
   */
  prediction_outcome_selected: {
    venue: string
    /** Where the click came from: the header strip, the ladder, the ticket. */
    surface: 'header' | 'ladder' | 'ticket' | 'board'
    /** 1 is the favourite. Uncapped, because the tail is the finding. */
    rank: number
    /** How many answers the event publishes. */
    field_size: number
  }
  watchlist_changed: { action: 'added' | 'removed' }
  /** A venue was blocked in the user's region — demand we can't serve. Sent by
   * the window over a chart without prices, and by the notices that stand
   * where a ticket or a key form would be. */
  geo_restriction_shown: { venue: string }
  command_palette_opened: Record<string, never>

  // ── Chart engagement (the core loop) ──────────────────────────────
  timeframe_changed: { timeframe: string }
  /** Which type was picked, and on which asset class — the class is what
   * says whether the per-class default was accepted or rejected. */
  chart_type_changed: { chart_type: string; asset_class: string }
  /** What the price axis shows was changed. The class says whether memecoins
   * opening in market cap is what people want, and whether anybody wants it on
   * the others. A `price` soon after a `percent` is somebody who did not mean
   * to be there. */
  chart_value_changed: {
    value: 'price' | 'marketCap' | 'percent' | 'index'
    asset_class: string
  }
  /** The price axis was made logarithmic or even. Says whether Log earns its
   * place in the toolbar. */
  chart_log_changed: { on: boolean; asset_class: string }
  drawing_tool_selected: { tool: string }
  /** A row of the list of drawings was dropped somewhere else. Says whether
   * anybody wants to choose what lies in front of the candles. */
  drawings_arranged: Record<string, never>
  /** A long or a short on the chart filled the order ticket. Says whether
   * drawing a trade is a way to place one, and how often the exchange cannot
   * take its exits (`market-only`): whether the entry was at the price or away
   * from it, never where. */
  ticket_filled_from_drawing: {
    side: 'buy' | 'sell'
    entry: 'now' | 'limit'
    exits: 'together' | 'after' | 'market-only' | 'never'
  }
  /** A Shift+drag quick measure finished on the desktop chart. Fires once per
   * measurement that actually moved, never for a plain Shift+click. Carries
   * nothing: the question is whether the gesture is found at all, next to
   * `drawing_tool_selected` with `tool: 'measure'`. */
  chart_quick_measure_used: Record<string, never>
  /** Chart bars were exported to CSV. Shape of the export only — never the
   * instrument, the row count, or anything priced. */
  chart_data_exported: {
    range: 'visible' | 'all'
    time_format: string
    with_indicators: boolean
    with_compares: boolean
  }

  // ── Revenue attribution ───────────────────────────────────────────
  /** User clicked a venue signup (affiliate) link. */
  affiliate_link_clicked: { venue: string }

  // ── Web panel ─────────────────────────────────────────────────────
  /** A website was opened next to the board. `site` is one of ours or 'other':
   * never an address, and never what it is about. `from` tells whether the
   * list of sites is enough, or people type what is missing from it. */
  web_page_opened: {
    site: string
    from: 'site' | 'look' | 'address' | 'search' | 'saved' | 'fake'
  }
  /** Somebody went from a coin that a page mentions to its chart. This is what
   * a browser in a terminal is for, so it is the number to watch. */
  web_coin_opened: { asset_class: string }
  /** A video was put in the corner, by its button. */
  web_corner_opened: { by: 'button' }
  /** A page got a window of its own. */
  web_window_opened: Record<string, never>
  /** Somebody asked the assistant about the page they are on. */
  web_page_asked: Record<string, never>
  /** An address that pretends to be an exchange was stopped, and what they did
   * next. Tells whether the notice stops people or gets in their way. */
  web_fake_stopped: { then: 'real' | 'anyway' }
  /** A sign-in asked for a security key or passkey, which macOS and Linux keep
   * from the panel. Tells whether asking Apple for it is worth the work. */
  web_key_refused: { then: 'told' | 'code' }

  // ── AI copilot / research ─────────────────────────────────────────
  /** A chat request reached the AI transport (content is never captured).
   * `provider` is the inference plugin id; `model` a model id, or
   * 'plugin-stream' for text-only plugin providers. */
  copilot_message_sent: { provider: string; model: string; persona: string }
  /** One event per tool invocation in an agentic run — which of the ~60
   * copilot capabilities actually get exercised. */
  copilot_tool_used: { tool: string }
  /** An agentic run finished. */
  copilot_run_completed: {
    outcome: 'success' | 'error'
    tool_calls: number
    duration_ms: number
  }
  /**
   * Somebody asked for a report: from the page, from the chat, or one that
   * looks again by itself. `about` is a kind of instrument, a group or a
   * topic, `question` one of the listed ones, and `asked` whether they typed
   * something. Never what it is about, and never the words. */
  research_started: {
    origin: 'page' | 'chat' | 'again'
    about: string
    question: string
    reads: 'everywhere' | 'official' | 'sites' | 'terminal'
    asked: boolean
    effort?: string
  }
  /**
   * A research report ended: which kinds of instrument get researched, how
   * often it works out, and how long people wait for it. */
  research_run_completed: {
    outcome: 'success' | 'error'
    asset_class: string
    question: string
    sources: number
    asked: boolean
    duration_ms: number
  }
  /**
   * Somebody asked something about a report they have, about all of it or
   * from one of its blocks. `question` is what the report itself answers.
   * Never the words. */
  research_follow_up_asked: { question: string; of: 'report' | 'block' }
  /** Its answer ended: how many drawings it has, and how often it looked in the
   * terminal and on the web. Tells whether the web is left for what only the
   * web knows. */
  research_follow_up_answered: {
    outcome: 'success' | 'error'
    question: string
    drawings: number
    terminal_reads: number
    web_searches: number
    duration_ms: number
  }
  /** There was a report already and it still holds. Did they read that one, or
   * ask for a new one anyway? Tells whether the time a report holds is right. */
  research_existing_shown: { choice: 'read' | 'new'; from: 'page' | 'chat' }
  /** A report stopped being true, and what the user had it do about that. */
  research_out_of_date: { by: 'day' | 'above' | 'below'; again: boolean }
  /** "Look again by itself" was turned on or off. */
  research_again_set: { on: boolean }
  /** Something a report names was looked at closer (once per kind and visit) or
   * opened on its chart. Tells whether names in a text are found at all, and
   * which kinds need a better card. The kind of market, never which one. */
  research_name_opened: { as: 'look' | 'chart'; kind: InstrumentClass }
  /**
   * A report was taken out of the terminal: as which file, all of it or the
   * figures of one block, and of which kind that block is. Tells which formats
   * are worth keeping. Never what it is about. */
  research_saved:
    | { as: 'pdf' | 'word' | 'excel' | 'text'; of: 'report' }
    | { as: 'excel' | 'csv'; of: 'block'; block: string }
  /** An assistant chat request reached the transport (content is never
   * captured). `surface` only applies to the per-page builder chats the
   * unified assistant replaces; it carries a persona instead. */
  assistant_message_sent: {
    provider: string
    model: string
    /** How hard it was asked to think. Absent: the model has no setting. */
    effort?: string
    surface?: 'indicators' | 'bots' | 'workflows' | 'notifications'
    persona?: string
  }
  /** One event per tool invocation in an assistant run. */
  assistant_tool_used: { tool: string }
  /** The model reached for a set of tools the screen had not brought in.
   * A set that is opened in most conversations belongs with the everyday
   * tools. `asked` is false when it called one without opening the set. */
  assistant_tool_set_opened: { set: string; asked: boolean }
  /** An assistant run finished. */
  assistant_run_completed: {
    outcome: 'success' | 'error'
    tool_calls: number
    duration_ms: number
  }
  /** The chat went from collapsed to open, and how. The reason it carries
   * `via`: the assistant is reachable by chord, by palette row and by
   * clicking the bubble, and only the bubble is visible without knowing it
   * exists. If the chord stays near zero after being advertised on the bubble
   * and in the palette, the chord is not the answer and the surface needs a
   * different affordance. */
  assistant_opened: { via: AssistantOpenSource }
  /** A starter on the assistant's empty screen was clicked instead of the
   * user writing their own opener. Answers whether the suggestions earn
   * their space, and which of the two sets does the work. The starter's
   * text is deliberately not sent: on a chart it names the pair. */
  assistant_starter_used: { position: number; context: 'chart' | 'global' }
  /** Somebody opened the line that hides the thinking and the tool calls.
   * It is closed by default since 0.11.0, so this says whether that was
   * right: opened during most runs, it should have stayed open. */
  assistant_work_opened: { while_running: boolean }
  /** An answer was copied out of the thread. The one signal that the chat
   * is producing something the user takes elsewhere. */
  assistant_answer_copied: Record<string, never>
  /** A fenced code block was copied. `language` is the fence's own tag, so
   * it answers what the assistant is actually being asked to write. Never
   * the code. */
  assistant_code_copied: { language: string }
  /** A Python block was sent straight into the workbench as a script. The
   * completion of "write me an indicator": anything short of this ends on
   * the clipboard. */
  assistant_code_opened_in_workbench: Record<string, never>
  /** The user asked for another answer to the same prompt. A rate worth
   * watching: regeneration is the cheapest signal that a persona or a model
   * is not landing. `after_error` separates a genuine retry from a redo. */
  assistant_regenerated: { after_error: boolean }
  /** A message was typed during a run and queued rather than lost. Tells us
   * whether unlocking the composer mattered. */
  assistant_message_queued: Record<string, never>
  /**
   * Somebody changed what the assistant should know about them. Which of the
   * two notes have anything in them, and never a word or a length: do people
   * tell it how they trade, or only how to talk?
   */
  assistant_notes_changed: { trade: boolean; answer: boolean }
  /**
   * The assistant asked whether to remember something. Which of the three
   * kinds, never the words: whether it asks about the right things shows in
   * how many are answered with yes.
   */
  assistant_memory_asked: {
    kind: 'rule' | 'answer' | 'idea'
    replaces: boolean
    limit: boolean
  }
  /**
   * What they said to that card, and whether they changed the words or the
   * prices first. The first number to look at: does it ask about things
   * people want kept?
   */
  assistant_memory_answered: {
    kind: 'rule' | 'answer' | 'idea'
    answer: 'kept' | 'declined' | 'undone'
    edited: boolean
  }
  /** "Remind you, or stop you?" Which limit it was, never the number. */
  assistant_memory_limit: {
    kind: 'daily_loss_percent' | 'trades_per_day'
    answer: 'set' | 'reminds'
  }
  /** Somebody opened the list of what it knows, and from where. */
  assistant_memory_opened: { via: 'blank' | 'mark' | 'news' }
  /** Something typed into the list by hand, without the assistant asking. */
  assistant_memory_added: { kind: 'rule' | 'answer' | 'idea' }
  /** A conversation started without any of it. */
  assistant_memory_left_out: Record<string, never>
  /**
   * The price of an idea was reached. Never which coin or price. `news_opened`
   * says whether the window opened on it, which is the point of telling.
   */
  assistant_idea_turned: { to: 'on' | 'wrong' }
  assistant_idea_news: {
    to: 'on' | 'wrong'
    answer: 'shown' | 'asked' | 'closed' | 'moved'
  }
  /** Something remembered was forgotten, in the chat or in the list. */
  assistant_memory_forgotten: { count: number; via: 'chat' | 'list' }
  /**
   * Somebody opened the count behind the figure under an answer: do people
   * watch what their AI costs? `priced` is whether it was money or only
   * tokens. Never how much.
   */
  assistant_usage_opened: { provider: string; priced: boolean }
  /** The assistant took the user to a page. `with_target` is the question
   * this event exists for: pages now accept the id of the record to open,
   * and a run that keeps navigating without one is dropping people on a
   * list to search by hand. `page` is one of our own page ids, never a
   * URL, so no record id and nothing the user typed is captured. */
  assistant_navigated: { page: string; with_target: boolean }
  /** The assistant put a spotlight on part of the terminal. The question is
   * whether it points at all, and at what: a run that only ever glows the
   * shell after navigating is not really using this, and a target nobody is
   * ever pointed at is one we can stop publishing. `target` is one of our own
   * surface ids (`pane:chart`, `shell`), never a record id. `landed` is false
   * when the target was not on screen, which is the failure worth counting. */
  assistant_highlighted: { target: string; landed: boolean }
  /** A conversation was started, opened from the rail, renamed or deleted.
   *
   * The question the rail exists to answer: does anyone go back? If
   * `switched` never fires while `created` does, threads are a filing
   * cabinet nobody opens and the rail is costing 176px for nothing.
   * `renamed` answers the narrower one: model-written titles are good
   * enough most of the time, so if people are correcting them by hand
   * often the titling prompt is the thing to fix. `count` is how many the
   * user has, which is the other half of it: a feature that matters looks
   * different at three threads and at thirty. Titles and message content
   * are never captured, and cannot be: conversations are stored on the
   * user's device and nothing here reads them. */
  assistant_conversation_action: {
    action: 'created' | 'switched' | 'renamed' | 'deleted'
    count: number
    surface: 'dock' | 'mobile'
  }
  /** The answer to the rail's one-time cloud-sync question.
   *
   * The only thing worth measuring about an opt-in: what share of people
   * who are asked say yes. If it is very high the default is wrong and
   * conversations should sync out of the box; if it is very low the banner
   * is costing rail space for nothing. `surface` separates the desktop rail
   * from the phone's, which ask in different amounts of room. No thread
   * content, ids or counts ride along. */
  assistant_sync_choice: { enabled: boolean; surface: 'dock' | 'mobile' }
  /** User pinned a provider plugin for a capability ('auto' = unpinned). */
  ai_provider_selected: { capability: string; plugin_id: string }
  /** Someone changed who answers, in the switch at the top of the assistant.
   * `changed` is which of the three it was. Answers whether people use more
   * than one AI, more than one model, or the effort at all, which decides how
   * much room each keeps in that panel. Sent once per visit to the panel with
   * what it ended on, not per step of the effort. */
  ai_switched: {
    changed: 'provider' | 'model' | 'effort'
    plugin_id: string
    model: string
    effort?: string
    surface: 'dock' | 'mobile' | 'research'
  }
  /** An AI provider (model or web search) was activated. `method` says how
   * the credential arrived: a pasted key, a sign-in (OpenRouter, ChatGPT), or
   * a local server with none. The end of the connect funnel that
   * `ai_connect_prompt_shown` opens. */
  ai_provider_connected: {
    plugin_id: string
    capability: string
    method?: AiConnectMethod
  }
  /** Someone with no AI connected met the "connect your AI" prompt. `trigger`
   * is what they did to get there: sent a message, tapped a starter, arrived
   * from a "Build with AI" button, or opened it themselves from the empty
   * screen, the header chip or Settings. The top of the funnel: divided into
   * `ai_provider_connected` it says whether asking first and connecting second
   * converts. The question text is never sent. */
  ai_connect_prompt_shown: {
    surface: AiConnectSurface
    trigger: 'message' | 'starter' | 'seed' | 'manual'
  }
  /** A way of connecting was picked on that prompt. Answers which door people
   * actually use, which decides the order they are listed in. `plugin_id`
   * only once a specific provider is chosen. */
  ai_connect_option_selected: {
    option: 'chatgpt' | 'openrouter' | 'key' | 'local' | 'search'
    plugin_id?: string
    surface: AiConnectSurface
  }
  /** The connect dialog was closed without a provider being connected.
   * `last_step` is how far they got, so a wall of key forms abandoned at
   * `provider` reads differently from people who never left `home`. */
  ai_connect_abandoned: {
    last_step:
      'home' | 'keys' | 'provider' | 'chatgpt' | 'openrouter' | 'search'
  }
  /** A browser sign-in came back without connecting anything. Tells a user
   * who said no (`declined`, `plan-off`) from a flow that broke (`failed`,
   * `network`, `timeout`), which are opposite problems. Never the account. */
  ai_sign_in_failed: {
    plugin_id: string
    reason:
      | 'declined'
      | 'plan-off'
      | 'ineligible'
      | 'different-account'
      | 'timeout'
      | 'network'
      | 'signed-out'
      | 'failed'
  }
  /** The first answer after connecting finished streaming. The moment the
   * whole flow exists for. `seconds_since_prompt` is the wall-clock from the
   * prompt to this answer, bucketed by the caller to whole seconds. */
  ai_first_answer: { plugin_id: string; seconds_since_prompt: number }
  /** A provider error was shown with a named cause instead of the generic
   * retry strip. `kind` is our own classification, never the vendor text. */
  ai_provider_error_shown: { plugin_id: string; kind: AiProviderErrorKind }
  /** A typed billing gate (402) was shown — subscription required or
   * credits exhausted. Key funnel signal for Intelligence. */
  ai_billing_gate_shown: { code: string }

  // ── Indicators ────────────────────────────────────────────────────
  /** An indicator was added to a chart from the picker. */
  indicator_added: { indicator_type: string; source: 'builtin' | 'custom' }
  /** An indicator was taken off a chart — kept-vs-discarded signal. */
  indicator_removed: { indicator_type: string; source: 'builtin' | 'custom' }
  /**
   * A pair was put on a chart to compare it with. Its kind, never which one,
   * and whether people pick from the list or type.
   */
  compare_added: { asset_class: string; from: 'list' | 'search' }
  /** All of them taken off at once, and which of the three buttons did it. */
  compare_cleared: { from: 'toolbar' | 'panel' | 'chart' }
  /**
   * Python workbench script run finished (script content never captured).
   * `from` says whether people find Run, and which of its places they find.
   */
  python_indicator_run: { outcome: 'success' | 'error'; from: RunFrom }
  python_indicator_saved: Record<string, never>
  /**
   * A number of a script was dragged to another value, in the code or on its
   * tile. Once per drag. Says whether people find that the numbers move.
   */
  python_indicator_number_dragged: { from: 'code' | 'tile' }
  python_indicator_exported: Record<string, never>
  /** A script came in from a paste, a file, or a fork (content never captured). */
  python_indicator_imported: { source: 'paste' | 'file' | 'fork' }

  // ── Settings & configuration ──────────────────────────────────────
  settings_section_viewed: { section: string }
  /** A risk-guardrail field changed — which setting, never its value. */
  risk_setting_changed: { setting: string }
  /** Regional routing choice (drives which venues are offered). */
  region_changed: { country: string }
  /** A cloud-sync switch moved. Domain id ('all' = the master), never data. */
  cloud_sync_toggled: { domain: string; enabled: boolean }

  // ── Security (local terminal lock) ────────────────────────────────
  /** The device-local screen lock was turned on or off. */
  security_lock_enabled: Record<string, never>
  security_lock_disabled: Record<string, never>
  /** Which trigger fired. Never attempt counts or unlock timings — those
   * describe how guessable someone's password is. */
  security_locked: { reason: LockReason }
  security_unlocked: { reason: LockReason }
  /** A before-trade identity check was answered. */
  security_trade_challenge: { outcome: 'passed' | 'failed' | 'cancelled' }
  /**
   * The lock screen's Face ID / fingerprint door. What happened, never which
   * sensor answered or how often it was refused — a refusal rate describes how
   * well someone's biometrics work, which is not ours to measure.
   */
  security_lock_biometric: { action: 'enrolled' | 'removed' | 'unlocked' }
  /** The forgotten-password path erased this device. */
  security_lock_reset: Record<string, never>
  /** A credential-vault protector was enrolled. Kind only — never key material,
   * never how many protectors exist (that describes how hard the vault is to
   * open). */
  security_vault_enrolled: { protector: VaultProtectorKind }
  security_vault_removed: { protector: VaultProtectorKind }
  /** The vault was opened. Which protector answered, never how long it took. */
  security_vault_unlocked: { protector: VaultProtectorKind }
  /** The vault was sealed by the explicit hard lock. */
  security_vault_hard_locked: Record<string, never>
  /**
   * The one-tap-unlock offer made after connecting a venue whose market data
   * needs the vault open. Whether it was taken, never anything about the
   * vault it was offered for — the point is to learn if the prompt lands at
   * the right moment, which the answer alone tells us.
   */
  security_passkey_nudge: { action: 'accepted' | 'dismissed' }
  /** Desktop only: the opt-in app-level vault was turned on or off. */
  security_vault_desktop_toggled: { enabled: boolean }

  // ── Plugins & connections ─────────────────────────────────────────
  /** Store product page opened — top of the install funnel. */
  plugin_page_viewed: { plugin_id: string }
  plugin_installed: { plugin_id: string }
  plugin_uninstalled: { plugin_id: string }
  plugin_toggled: { plugin_id: string; enabled: boolean }
  /**
   * The install sheet for a community plugin, or any plugin with its own
   * panes, was answered. Says whether the warning costs installs, and how
   * many of those plugins bring UI.
   */
  plugin_install_consent: {
    plugin_id: string
    outcome: 'approved' | 'declined'
    community: boolean
    remote_panels: number
  }
  /** An update asked for more access and the user answered the review. */
  plugin_permissions_reviewed: {
    plugin_id: string
    outcome: 'approved' | 'declined'
  }
  /**
   * A plugin pane was stopped by the terminal. `reason` is the budget or
   * contract it broke; a rising count for one plugin is a broken plugin.
   */
  plugin_panel_faulted: {
    plugin_id: string
    reason:
      | 'invalid'
      | 'too-busy'
      | 'too-large'
      | 'unresponsive'
      | 'crashed'
      | 'stopped'
  }
  /** Exchange API credentials saved locally. Venue id only — never keys. */
  venue_connected: { venue: string }
  venue_disconnected: { venue: string }
  /** Wallet linked for DEX trading. Chain only — never addresses. */
  wallet_connected: { chain: string }
  /**
   * The pair header's connection dot went amber while the sockets were still
   * up: streams have fallen behind the cadence they had been keeping.
   *
   * The one question this answers is whether the thresholds behind that state
   * are calibrated. They were derived from what a healthy feed looks like, not
   * from data, and both failure modes are invisible from here: fire constantly
   * and the colour becomes furniture people learn to ignore, never fire and we
   * are back to a green dot over a frozen tape. Rate limited to one per venue
   * per minute at the call site, so a flapping link reports a bad link rather
   * than a histogram of it. `venue` is a connector id.
   */
  market_data_delayed: { venue: string }
  /**
   * The one-time explainer the Equities desk shows when no broker key is
   * provisioned. Two questions it answers that nothing else can: does a
   * trader who lands on a gated board ever reach the connect wizard, and how
   * many simply leave. `venue` is a connector id, the same one
   * `venue_connected` carries, which is what lets the two be joined into a
   * funnel.
   */
  equities_connect_prompt_shown: { venue: string }
  equities_connect_prompt_decided: {
    venue: string
    action: 'connect' | 'dismissed'
  }

  // ── Workspaces & workflows ────────────────────────────────────────
  /** Composition of the active layout — what users actually build. Fired on
   * mount and whenever the pane composition changes (resizes are ignored).
   * `workspace` is the surface kind, never a user-assigned name or id. */
  layout_snapshot: {
    workspace: WorkspaceKind
    pane_count: number
    column_count: number
    cell_count: number
    pane_types: Array<string>
    pane_type_counts: Record<string, number>
    visible_pane_types: Array<string>
  }
  /** Accumulated on-screen seconds per pane type — which panels earn their
   * pixels. Flushed periodically, on tab-hide, and on workspace switch. */
  panel_dwell: { pane_type: string; seconds: number; workspace: WorkspaceKind }
  preset_applied: { preset: string; workspace: WorkspaceKind }
  /** They took their own board back right after: the ready-made one did not
   * convince. Read against `preset_applied`, it says which boards to fix. */
  preset_undone: { preset: string; workspace: WorkspaceKind }
  /**
   * A chart pane was given a symbol of its own from its toolbar chip —
   * the thing that makes a Dual/Triple/Quad board worth opening. `scope`
   * says who took the write: the pane itself, or the workspace variable it
   * is bound to. No symbol here; the taxonomy carries none.
   */
  chart_pane_pair_pinned: { scope: 'pane' | 'variable' }
  /** Which asset-class desk traders actually work from on Discovery. */
  discovery_section_selected: { section: string }
  /**
   * A memecoin board row was opened, and from WHICH of the four columns.
   *
   * The one question the board cannot answer without an event. Visiting the
   * section is already covered by `discovery_section_selected`; what that
   * cannot say is whether people actually trade the launches or only ever open
   * the graduated names, and those two answers point at very different next
   * features. `stage` is our own product surface, never the token: no symbol,
   * no mint, no size.
   *
   * `chain` rides along for one decision. Legendary rows open on six different
   * chains, and their trade panes are served by a different source than the
   * Solana ones, with less to say on it (no holders, no audit). Whether that
   * half of the board is worth deepening is a question about how often anyone
   * opens an EVM row, and nothing else we collect can answer it. A chain id is
   * a public network name, not a token and not a wallet.
   */
  memecoin_row_opened: {
    stage: 'new' | 'graduating' | 'graduated' | 'legendary'
    chain: string
  }
  /**
   * A trader opened the closer look at a coin, by resting on its row or, on a
   * phone, by holding it.
   *
   * Once per list and visit, because the question is whether anybody finds it
   * and on which of the four lists it earns its place. How many cards one
   * reader goes through is their business and says nothing we would act on.
   */
  memecoin_preview_opened: {
    stage: 'new' | 'graduating' | 'graduated' | 'legendary'
    surface: 'desktop' | 'mobile'
  }
  /**
   * A coin's address was copied from that closer look. The one thing it offers
   * besides reading, so it says whether people take coins elsewhere from here.
   * Never which coin.
   */
  memecoin_address_copied: {
    stage: 'new' | 'graduating' | 'graduated' | 'legendary'
    surface: 'desktop' | 'mobile'
  }
  /**
   * The venue a Discovery section is pointed at was changed from its bar.
   *
   * Answers whether the picker is used at all — the preference was only
   * writable from a chart page before, so "does anyone switch venue while
   * browsing" has never had an answer. `venue` is a connector id and
   * `section` an asset class: both name our own surfaces, never the person.
   */
  discovery_venue_changed: { venue: string; section: string }
  /**
   * A venue offered as the way out of "no data for this pair" was taken, and
   * what the live listing check had said about it at the moment of the click.
   *
   * The row used to be a guess, and the failure mode it produced is invisible
   * from any single event: the user switches venue, hits the same empty state,
   * switches again. `status` is what makes that measurable: `listed` means the
   * venue answered with candles before the click, `unknown` means it could not
   * be asked (no history provider, or a rate limit), and a run of `unknown`
   * clicks followed by another empty state is the check failing to do its job.
   * Both fields name our own surfaces: a connector id and a probe verdict.
   */
  venue_alternative_taken: { venue: string; status: 'listed' | 'unknown' }
  /**
   * The on-chain board could not draw a chain's pools, and why.
   *
   * The question this answers is whether the DEX Discovery board is usable in
   * a browser at all. Its pool data comes from one public free-tier API, and
   * when that API refuses, every pane on the board goes with it — so "how
   * often does a reader open this board and get nothing" is not something the
   * pane can tell us from here. `outcome` separates the provider refusing
   * (ours to fix, by pacing or by paying) from the provider answering with
   * pools that nothing on the board could rank (the quality bar's doing).
   * `chain` is a Pairlens market id, which names our own product surface.
   */
  dex_pool_map_empty: {
    chain: string
    outcome: 'provider_refused' | 'below_quality_bar' | 'no_pools_listed'
  }
  workspace_opened: { workspace: WorkspaceKind }
  workspace_created: { workspace_count: number }
  workspace_deleted: { workspace_count: number }
  /** The current arrangement kept by name — `workspace` is the surface it was
   * saved from, `mode` separates a new workspace from a write-back. */
  workspace_layout_saved: { workspace: WorkspaceKind; mode: 'new' | 'update' }
  /** Template product page opened — top of the apply funnel. */
  workspace_template_viewed: { template_id: string }
  workspace_template_applied: { template_id: string; community: boolean }
  workflow_saved: { step_count: number }
  /** `status` is the executor's verdict: completed | partial | failed | cancelled. */
  workflow_run_completed: { status: string; step_count: number }
  /** Layout panes added/removed — which surfaces users actually assemble. */
  panel_added: { pane_type: string }
  panel_removed: Record<string, never>
  /**
   * A panel already on the board was moved, by hand or from its menu. `move`
   * is the kind of place it went to, which is what says whether people split,
   * stack or lay things side by side.
   */
  panel_moved: { pane_type: string; move: 'tab' | 'top' | 'bottom' | 'column' }
  /**
   * A panel was committed from the add-panel dialog. Separate from
   * `panel_added`, which also counts panels arriving from templates, presets
   * and the assistant — this one is only the picker, and it exists to answer
   * whether the picker's own machinery earns its keep: `searched` says whether
   * anyone types rather than browses, and `rank` is the zero-based row the
   * user committed from, which is the ranking's own score. The query text is
   * deliberately absent: it is free text the user typed.
   */
  panel_picker_committed: {
    pane_type: string
    searched: boolean
    rank: number
  }

  // ── DEX liquidity & bridging ──────────────────────────────────────
  /** A cross-chain bridge transfer was submitted and signed. Chains and the
   * routing tool name our product surface; amounts, assets and addresses are
   * deliberately absent (the privacy rules above apply doubly to a
   * money-moving event). Measures whether the bridge surface earns its keep. */
  bridge_executed: { from_chain: string; to_chain: string; tool: string }
  /** An LP position write was submitted from the manage-liquidity pane.
   * Which verb people use decides where that pane's polish budget goes. */
  lp_action_submitted: {
    action: 'collect' | 'decrease' | 'increase'
    chain: string
  }

  /** The liquidation map's data source was switched. Which collector (and
   * window) a trader actually reads decides whether a second collected venue
   * or a BYOK vendor earns further investment. Venue ids name our surface. */
  liquidation_map_source_changed: { venue: string; window_hours: number }

  // ── Discovery ─────────────────────────────────────────────────────
  /** Movers pane tab switch — answers whether the New listings tab (and the
   * long-tail tabs) are found at all. The tab id names our surface. */
  movers_tab_selected: { tab: string }
  /** A trader opened the closer look at a row of a movers list. Once per kind
   * and visit, like the memecoin one: it says which of the six cards anybody
   * finds. The kind names our card, never what was on it. */
  mover_preview_opened: {
    kind: 'coin' | 'stock' | 'perp' | 'odds' | 'nft' | 'listing'
  }
  /** The prediction board's category rail, used. A rail nobody clicks is a
   * dead column on the busiest board in the product. Carries our own category
   * vocabulary, never an event title or a venue's raw tag; null clears back
   * to Trending. */
  /** The NFT Discovery chain rail, used. NFT data is chain-scoped at every
   * provider, so this is the one signal that says whether the multi-chain
   * story is worth its column or whether the whole class is Ethereum with a
   * long tail. The chain slug names our own surface, never a collection. */
  nft_chain_selected: { chain: string }
  /** A ranking axis picked on the collections table. Five axes ship; this is
   * how we learn whether traders rank by volume, by floor move or by
   * something we guessed wrong about. */
  nft_ranking_sort_selected: { sort: string }
  /** A collection opened from any NFT Discovery pane. `source` names the pane
   * our own way (rankings, movers, mints, tape), which answers which of the
   * five surfaces on that board is actually finding things. Never carries the
   * collection: an NFT holding is a public on-chain position and naming it
   * beside a session is more identifying than a ticker. */
  nft_collection_opened: { source: string }
  /** One token's own page opened. Says whether people look at single items or
   * stay with the collection as a book. The chain only: never the collection
   * or the token, which name a public on-chain position. */
  nft_item_opened: { chain: string }
  /** The ladder, read. The whole feature rests on the claim that a collection
   * is a book rather than a gallery, and this is the only signal that tests
   * it: if the items grid is opened ten times for every ladder interaction,
   * the claim is wrong and the board should be rearranged. `side` says which
   * half was engaged. */
  nft_ladder_engaged: { side: 'ask' | 'bid' }
  /** An NFT ticket submitted, by intent. The five intents are genuinely
   * different products (a sweep is a market order, a collection offer is a
   * resting bid, `buy` is one named token), and they cost different amounts to support, so we need to
   * know which ones are used before investing further. `size` is an item
   * count, which is not a financial exposure; no price, no collection. */
  nft_order_submitted: {
    intent: 'sweep' | 'offer' | 'list' | 'accept' | 'buy'
    size: number
  }
  prediction_category_selected: { category: string | null }
  /** The full field opened from a race card — answers whether a four-runner
   * preview is the right depth or the cards should carry more rows. The count
   * is how many runners the preview hid, never which event. */
  prediction_full_field_opened: { runners_hidden: number }
  /** A span picked on the probability chart. The chart replaced the price
   * chart on the prediction boards, so this is how we learn whether a
   * prediction is read over hours or over weeks — and whether five spans is
   * four too many. `runners` is how many lines were drawn, which says whether
   * the multi-outcome view is what people came for; never which event. */
  prediction_chart_window_selected: { window: string; runners: number }
  /** Lines or stacked bands. The stacked view exists because a fixed 0-100%
   * axis crushes a race into the bottom of the pane, and it ships as the
   * default — so this is the one signal that says whether that default was
   * right, or whether people switch straight back. Only offered on a field
   * that is a partition, so a low count here also measures how many events
   * are stackable at all. `runners` is how many were drawn, never which
   * event. */
  prediction_chart_view_selected: { view: string; runners: number }
  /** A row opened from the crypto up/down scanner. Three questions at once:
   * whether the recurring windows are worth their place at the top of the
   * discovery board, which horizon people actually trade (a fifteen-minute
   * window and a daily one are different products), and whether the model
   * column is doing any work — `hasModel` is false when the settlement candle
   * or the volatility sample was missing, so a high share of false rows means
   * the join to spot is failing in the field. Venue and horizon name our own
   * surfaces; never the contract, the asset or any size. */
  prediction_updown_opened: {
    venue: string
    horizon: string
    hasModel: boolean
    /** Which shape the click came from: 'focus' or 'board'. */
    view: string
  }
  /** The pane has two shapes and only one can be the default. This is the
   * question that decides which: does anyone switch, and in which direction.
   * A board that is never switched away from means the focus card is not worth
   * its build; a focus card nobody leaves means the scanner belongs behind a
   * link rather than a toggle. `view` is the shape switched TO, and it names
   * our own surface and nothing about the contract. */
  prediction_updown_view_changed: { view: string }
  /** Whether the asset switcher is used at all, which is the one interaction
   * the focus card adds over a static pane — and the one that costs a ticker
   * and a trade subscription each time. Asset is a public ticker on a public
   * contract slate, carries no position and no size. */
  prediction_updown_asset_selected: { asset: string; horizon: string }

  // ── Alerts & notifications ────────────────────────────────────────
  alert_created: { kind: string }
  alert_triggered: { kind: string }
  /** Per-channel delivery outcome — surfaces dead webhooks and denied
   * OS-notification permissions. */
  alert_delivery: { channel: string; ok: boolean }

  // ── Desktop conversion ────────────────────────────────────────────
  /**
   * Browser build only: a desktop installer link was opened. `os` is the
   * build that was downloaded, `current_os` the machine that asked — the gap
   * between them is the interesting part (people fetching a build for another
   * machine), and `asset` names our own release artifact.
   */
  desktop_download_clicked: {
    os: string
    current_os: string
    asset: string
  }
  /**
   * Phone only: somebody sent the terminal's address to their computer. Says
   * whether the phone is a way in to the full terminal. The marketing site's
   * `install_page_shared` is the same step from the install page.
   */
  desktop_invite_shared: { method: 'native_share' | 'copy_link' }
  /**
   * Browser build only: the one-time notice on a page whose feature needs the
   * app to be running (`surface` is `notifications` or `bots`). `shown` fires
   * once per surface per device, so the pair is a conversion rate, not a
   * volume — if nobody clicks through, the copy is wrong or the toast is.
   */
  desktop_nudge_shown: { surface: string }
  desktop_nudge_clicked: { surface: string }

  // ── Growth prompts ────────────────────────────────────────────────
  /**
   * A support-us prompt (GitHub star today, review sites later) was shown to
   * an engaged user. `action` names the ask, `asks` is the lifetime count on
   * this device — shown/clicked/dismissed together measure whether the
   * eligibility heuristic finds the right people at the right moment.
   */
  growth_prompt_shown: { action: string; asks: number }
  /** The prompt's CTA was clicked (the star page was opened). */
  growth_prompt_cta_clicked: { action: string; asks: number }
  /** The prompt was declined: `later` snoozes, `never` is permanent. */
  growth_prompt_dismissed: { action: string; kind: 'later' | 'never' }

  // ── User-submitted feedback ───────────────────────────────────────
  /**
   * A bug report / idea the user deliberately typed and sent from the
   * feedback dialog. The one sanctioned exception to the no-free-text rule
   * above: the text IS the payload, the user wrote it knowing it is sent,
   * and the dialog says so before it goes. `route` is the matched route
   * template (`/_terminal/$cls/$market/$id`), never a resolved path with ids
   * in it.
   */
  bug_report: {
    category: 'bug' | 'idea' | 'other'
    message: string
    app_version: string
    route: string
    platform: 'desktop' | 'web'
  }

  // ── Lifecycle & personalization ───────────────────────────────────
  /** The optional Welcome tour was finished. */
  onboarding_completed: Record<string, never>
  /**
   * A tour step came on screen. The tour's funnel: consent is asked on the
   * first screen now, so drop-off between steps is finally visible. `step`
   * is our own step id.
   */
  onboarding_step_viewed: { step: string }
  /** The tour was left from `step` for the live terminal. */
  onboarding_skipped: { step: string }
  /**
   * A Get started checklist item was opened. Which first moves a new profile
   * makes, and whether the checklist earns its corner.
   */
  get_started_item_opened: { item: 'tour' | 'connect' | 'sign_in' }

  // ── Before you trade gate ─────────────────────────────────────────
  // The two confirmations that make a profile Trading-ready (a declared
  // country and the acknowledgments). None of these carries the country or
  // which venue was being connected: the gate's own funnel only.
  /**
   * The gate opened. `connect` = a first account or wallet; `order` = an
   * order, swap, LP add or bridge from a profile that is not ready (a Terms
   * bump, a cleared country, or a profile that declined its country).
   */
  trading_gate_shown: { trigger: 'connect' | 'order' }
  trading_gate_step_completed: { step: 'country' | 'terms' }
  trading_gate_completed: { trigger: 'connect' | 'order' }
  /** Closed on `step` without finishing. Nothing was saved or sent. */
  trading_gate_abandoned: { step: 'country' | 'terms' }
  /** Sign-in funnel: OTP email requested → signed_in (OTP verified). */
  otp_requested: Record<string, never>
  /**
   * The security check before a code send produced no token, so the send went
   * without one. `reason` is why, `mode` which way this build runs the check
   * (inline, the desktop window, the dev popup). How often real people land
   * here decides when the App Server can start refusing tokenless sends.
   */
  sign_in_check_failed: {
    reason: SignInCheckFailure
    mode: SignInCheckMode
  }
  signed_in: Record<string, never>
  signed_out: Record<string, never>
  /**
   * An update was offered. `recommended` is every release; `required` is the
   * App Server refusing accounts to this version. Accepted over shown says
   * whether putting it away for a day is too gentle, or a mandatory one too
   * easy to ignore.
   */
  update_prompt: {
    kind: 'recommended' | 'required'
    action: 'shown' | 'accepted' | 'closed'
  }
  theme_changed: { theme: string }
  /** UI language switched; steady-state language rides on every event as
   * the `app_language` super property. */
  language_changed: { language: string }
  /** A layout tab was brought to the front — panel engagement, not just
   * composition. */
  panel_focused: { pane_type: string }

  // ── Mobile terminal ───────────────────────────────────────────────
  /**
   * The phone shell mounted. `entry` separates a cold load on a phone from a
   * desktop window dragged under 768px — the second is a developer or a
   * curious user, and mixing them would flatter the mobile numbers.
   */
  mobile_terminal_opened: {
    entry: 'direct' | 'resize'
    /** Opened from the Home Screen, as an app. */
    installed: boolean
  }
  /**
   * The way from the browser onto the phone's Home Screen: the strip at
   * the top, the guide, and Android's own question (an iPhone never tells).
   * `way` is the kind of browser (`mobile/install/install-way.ts`), which says
   * which set of steps people get stuck on. Whether they made it is
   * `mobile_terminal_opened` with `installed`.
   */
  install_banner_closed: { way: string }
  install_guide_opened: {
    from: 'banner' | 'settings' | 'search'
    way: string
  }
  install_prompt_answered: { accepted: boolean }
  /**
   * A mobile destination was opened. Which of the five surfaces earns its
   * place in the tab bar — the phone's equivalent of `panel_focused`.
   */
  mobile_tab_changed: {
    tab: 'watchlist' | 'trade' | 'chart' | 'copilot' | 'discover'
  }
  /**
   * A prediction event surface opened on the phone. Answers whether the
   * clarity work is used: does anyone walk from a chart back to the event, and
   * does the race ladder earn its screen. Names our own surfaces only.
   */
  mobile_prediction_surface_opened: {
    surface: 'event' | 'ladder'
    source: 'chart_strip' | 'event_screen' | 'trade_ticket' | 'events_board'
  }
  /**
   * The phone's Chart tab switched between the probability view and candles.
   * The odds view is the new default, so this is the one number that says
   * whether that default was right: a stream of switches to `candles` means
   * people came to a prediction chart wanting a price chart after all. Never
   * carries which contract.
   */
  mobile_prediction_chart_view: { view: 'odds' | 'candles' }
  /**
   * The chart's inspect crosshair was raised by a press and hold. The gesture
   * is invisible by nature, so this is the only number that says whether the
   * hint found anyone: a flat line means people are still panning around
   * looking for a price. `timeframe` says which charts get read rather than
   * watched — it names a control of ours, never a market.
   */
  mobile_chart_inspected: { timeframe: string }
}

/**
 * Emit a declared product event. No-op unless the user opted in to
 * analytics (consent is checked inside `captureEvent`).
 */
export function track<TEvent extends keyof AnalyticsEvents>(
  event: TEvent,
  ...args: AnalyticsEvents[TEvent] extends Record<string, never>
    ? []
    : [properties: AnalyticsEvents[TEvent]]
): void {
  const properties = args[0] as Record<string, unknown> | undefined
  // Local engagement tally for the growth prompts (lib/growth). Not
  // analytics: device-local counters, independent of consent, never sent.
  recordGrowthSignal(event, properties)
  captureEvent(event, properties)
}
