// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Typed product-event taxonomy for the marketing site, and the one delegated
// listener that emits most of it.
//
// Same contract as the terminal's `analytics-events.ts`: every event the site
// can emit is declared here with the exact property set it may carry, and call
// sites use `track()` rather than `captureEvent()` directly, so an event
// cannot grow an undeclared property without touching this file — which is
// where the privacy review happens.
//
// Privacy rules:
// - No PII and no free text the visitor typed. The affiliate claim form is the
//   sharp edge here: an email, a link name and referral codes are typed into
//   it, and NONE of them is captured, only that a step happened and how many
//   venues were picked.
// - Identifiers are fine when they name OUR OWN surface (a nav label, a plan
//   name, a feature name, a venue id, an FAQ question we wrote). Those
//   describe the page, not the person.
// - Everything rides the same consent posture as pageviews: cookieless while
//   consent is pending or declined, cookie-backed after accept. Nothing here
//   changes what is stored, only what is measured.
//
// Instrumentation style: ONE delegated activation listener reading data
// attributes and design system classes that already exist in the markup. The
// site's interactive bits are a mix of plain HTML, module scripts and React
// islands, and delegation is the only hook that reaches all three without a
// script import per component. Code that owns its own state (the docs search,
// the affiliate flow, the islands) imports `track` directly instead.

import { captureEvent, registerProperties } from '@/scripts/analytics'

/** Which page the visitor is on, coarse enough to group by in a dashboard. */
export type PageArea =
  | 'landing'
  | 'browser'
  | 'install'
  | 'charts'
  | 'connectors'
  | 'ai'
  | 'mcp'
  | 'headless'
  | 'plugins'
  | 'affiliates'
  | 'licensing'
  | 'compare'
  | 'docs'
  | 'legal'
  | 'other'

/** The machine the visitor is browsing from, not the build they downloaded. */
export type VisitorOs = 'mac' | 'win' | 'linux' | 'mobile' | 'unknown'

/** Where a link lives in the chrome. */
export type NavLocation =
  | 'header'
  | 'header-panel'
  | 'header-sheet'
  | 'footer'
  | 'footer-legal'
  | 'docs-header'
  | 'docs-sidebar'
  | 'docs-toc'
  | 'legal-toc'
  | 'body'

export interface MarketingAnalyticsEvents {
  // ── The two doors (the whole point of the site) ────────────────────
  /** An anchor into the hosted terminal was clicked. `surface` is the
   * placement, so the funnel reads per CTA rather than as one lump.
   * `header-back` is the bar that comes back when somebody scrolls up. */
  terminal_launched: { surface: string }
  /** The visitor showed intent on a launch CTA and we spent ~2 MB warming
   * the terminal's chunks for them. Fires at most once per page load, so the
   * ratio against `terminal_launched` is the honest read on whether the
   * bandwidth is buying anything. */
  terminal_prefetched: Record<string, never>
  /** A desktop release download started. `os` is the build that was asked
   * for; the `visitor_os` super property is the machine that asked, and the
   * gap between them is the interesting part. */
  download_clicked: { os: string; surface: string }
  /** "Nothing happened? Download it again" on /install. */
  download_retried: { os: string }
  /** A shell command was copied (install page, charts quickstart). `command`
   * is the leading token of our own printed command, never page input. */
  command_copied: { command: string }
  /** Phone visit: the page was sent to a computer instead of installed here. */
  install_page_shared: { method: 'copy_link' | 'native_share' }

  // ── Chrome & navigation ───────────────────────────────────────────
  /** An internal link in the site chrome. `label` is our own link text. */
  nav_clicked: { location: NavLocation; label: string; href: string }
  /** A link leaving pairlens.finance (GitHub, X, the hosted terminal is
   * tracked as `terminal_launched` instead). `domain` only, never a path
   * with anything visitor-specific in it. */
  outbound_link_clicked: {
    domain: string
    label: string
    location: NavLocation
  }
  /** `scroll`: from the bar that comes back when somebody scrolls up. */
  mobile_nav_opened: { from: 'top' | 'scroll' }
  docs_drawer_opened: Record<string, never>
  /** The cookie gate was answered. The durable consent record is PostHog's
   * own; this is the funnel view of it. */
  cookie_consent_decided: { decision: 'accepted' | 'declined' }

  // ── Reading depth ─────────────────────────────────────────────────
  /** Fired once per page at 25 / 50 / 75 / 100 percent scrolled. The honest
   * version of "did anyone read past the hero". */
  scroll_depth_reached: { depth: 25 | 50 | 75 | 100 }

  // ── Things a visitor can play with ─────────────────────────────────
  /** A request was handed to the demo in the first box on Home. `request` is
   * the prepared one it matched, or `none`; what was typed is never captured.
   * `source` says whether people type or only press what is there. */
  demo_request_sent: { request: string; source: 'chip' | 'box' }
  /** Two tiles on Home changed places. `how` tells dragging from the two
   * handles, and `board` the coloured wall from the panes under the prompt,
   * where nothing but a handle says that they move. `browser` is the chart and
   * the page at the top of /browser. */
  tiles_swapped: {
    how: 'drag' | 'handles'
    board: 'wall' | 'desk' | 'browser'
  }
  /** A clip was opened over the whole wall. `clip` is our own tile id. */
  clip_opened: { clip: string }
  /** An asset class was opened by hand, never by the timer. */
  asset_class_opened: { asset: string }
  /** A tab of the phone on Home. */
  phone_tab_opened: { tab: string }
  /** One of the example requests on /ai was opened. */
  ask_example_opened: { example: string }
  /** A plugin family was switched off or on in "Mix and Match". */
  plugin_family_switched: { family: string; on: boolean }
  /** Somebody typed in the plugin finder and stopped. Whether it found
   * anything, never what was typed. Once per page load and outcome. */
  plugin_searched: { found: boolean }
  /** One of the 18 themes was put on the terminal on /plugins. */
  theme_previewed: { theme: string; mode: 'dark' | 'light' }
  /** A question was picked under "Can I ...?" on /licensing. */
  license_question_picked: { question: string }

  /** Another need was picked under "What would it cost me?" on a page of
   * /compare. `need` is our own name for it, `plan` the plan of the other
   * product that came out, or for one that takes a fee the dollars a month on
   * the chip: whether people come with needs that cost money. */
  compare_price_asked: { with: string; need: string; plan: string }

  // ── Answers people go looking for ─────────────────────────────────
  /** An FAQ disclosure was opened (never the close). `question` is our own
   * copy, truncated — it is the label, not a search. */
  faq_opened: { question: string }

  // ── /browser, the web browser inside the terminal ─────────────────
  /** Somebody took the replay of the three days into their own hands. `day` is
   * our own name for it (x, reddit, youtube), `how` what they used: the name of
   * the day, the buttons of the drawn browser, the slider or a mark on it. Never
   * sent while it plays by itself. */
  browser_day_opened: {
    day: string
    how: 'chip' | 'back' | 'forward' | 'reload' | 'slider' | 'mark'
  }

  // ── /mcp, connecting an AI agent of your own ───────────────────────
  /** One of the things an agent builds was opened, by our own name for it. */
  agent_example_opened: { example: string }
  /** The example order was held to the end, or turned down, and what was allowed
   * with it. Says whether people try the part the page is about, and how far
   * they would let an agent go. */
  agent_order_answered: {
    answer: 'placed' | 'declined'
    allowed: 'once' | 'session' | 'today' | 'always'
  }
  /** One of the five switches was moved by hand, never by the page. */
  agent_switch_tried: { switch: string; on: boolean }
  /** The setup for another agent was opened: which ones people come with. */
  agent_client_picked: { client: string }

  // ── /headless, the command line ────────────────────────────────────
  /** Another command, or another answer about live orders, by our own name. */
  command_viewed: { command: string }

  // ── /charts, the developer-facing product page ────────────────────
  /** Somebody played with the charts on the page. `control` is what they used
   * (tool, type, indicator, market, look, speed), `value` the choice (for speed,
   * the trading day that was sent through the chart). The demo
   * that fills the window adds `window` (it did, once per page load, or its sign
   * to scroll on was pressed), `set` (a ready-made one), `surprise` and `code`
   * (copied, there or from the looks). The section with the 36 looks adds
   * `wardrobe`: the name of our own look, or which part of it was changed. */
  chart_skin_changed: { control: string; value: string }
  /** Somebody typed into the search of a page under /charts. Never what they
   * typed, only whether the page had it. */
  catalog_searched: { catalog: string; found: boolean }
  /** An indicator, a drawing tool or a chart type was opened big, from its card,
   * from its address or from the one next to it. `item` is our own name for
   * it. */
  catalog_item_opened: { catalog: string; item: string }
  /** One of the 53 tools ran on the chart of /charts/ai-tools. */
  catalog_tool_run: { tool: string }
  /** Another example, or the same one for another framework. `framework` says
   * which of our packages people are after: `connectors` is the exchange
   * library, which has no framework. */
  code_example_viewed: { example: string; framework: string }

  // ── /connectors, the exchange library ─────────────────────────────
  /** Somebody connected this browser to an exchange from the page (`all` for
   * every one of them at once). `ended` is `live`, or why the library could not,
   * in its own word for it: `needs-app`, `region`, `network`. Says which
   * exchanges developers come for, and where the demo lets them down. */
  connector_tried: { exchange: string; ended: string }
  /** The line of the recording was broken on purpose. `how` is our own name for
   * the button: cut, lose, sleep. */
  connector_line_broken: { how: string }
  /** Another exchange, or the switch for a broker code, under the order that is
   * spelled out. */
  connector_order_viewed: { exchange: string; broker: boolean }
  /** The slider under "How much does it add to my app?" was let go, or what the
   * app does was changed. `count` is how many exchanges it stood at. */
  connector_weighed: { count: number; what: 'prices' | 'orders' }

  // ── Docs ──────────────────────────────────────────────────────────
  docs_search_opened: { trigger: 'hotkey' | 'field' }
  /** A result was opened from the docs search. */
  docs_search_selected: { target: string }
  /** The prompt at the top of the docs was handed to an agent, or copied.
   * `topic` is one of our own chips. */
  docs_agent_asked: {
    agent: 'claude' | 'chatgpt' | 'perplexity' | 'grok' | 'copy'
    topic: string
  }
  /** "Did this help?" under an article. */
  docs_feedback_given: { page: string; helpful: boolean }

  // ── Affiliates ────────────────────────────────────────────────────
  affiliate_tier_picked: { tier: string }
  affiliate_venue_toggled: { venue: string; action: 'added' | 'removed' }
  /** The six digits were asked for. `returning` is somebody who came back to
   * change a link they have. */
  affiliate_code_sent: { returning: boolean }
  /** A link went live or was changed. Tier and count only, never its name or a
   * code. */
  affiliate_link_saved: {
    tier: string
    venue_count: number
    how: 'new' | 'changed'
  }
  affiliate_link_copied: Record<string, never>
  /** The server said no. `reason` is its own error code. */
  affiliate_claim_refused: { reason: string }
  /** A message for X was copied: asking for a Silver or Gold code, or a claim
   * to be made by hand. */
  affiliate_claim_copied: { tier: string; venue_count: number }
}

/** Path → coarse area. Kept here so events and dashboards share one map. */
export function pageArea(pathname: string): PageArea {
  if (pathname === '/' || pathname === '') return 'landing'
  if (pathname.startsWith('/docs')) return 'docs'
  if (pathname.startsWith('/install')) return 'install'
  if (pathname.startsWith('/browser')) return 'browser'
  if (pathname.startsWith('/charts')) return 'charts'
  if (pathname.startsWith('/connectors')) return 'connectors'
  // `/intelligence` is the old address of the same page; it redirects.
  if (pathname === '/ai' || pathname.startsWith('/ai/')) return 'ai'
  if (pathname.startsWith('/intelligence')) return 'ai'
  if (pathname.startsWith('/mcp')) return 'mcp'
  if (pathname.startsWith('/headless')) return 'headless'
  if (pathname.startsWith('/plugins')) return 'plugins'
  if (pathname.startsWith('/affiliates')) return 'affiliates'
  if (pathname.startsWith('/licensing')) return 'licensing'
  if (pathname.startsWith('/compare')) return 'compare'
  if (pathname.startsWith('/privacy') || pathname.startsWith('/terms')) {
    return 'legal'
  }
  return 'other'
}

/**
 * Emit a declared product event. `page_area` is merged in at capture time
 * rather than registered as a super property: the site navigates through
 * Astro's ClientRouter, and a super property registered on `astro:page-load`
 * races the pageview of the page it describes.
 */
export function track<TEvent extends keyof MarketingAnalyticsEvents>(
  event: TEvent,
  ...args: MarketingAnalyticsEvents[TEvent] extends Record<string, never>
    ? []
    : [properties: MarketingAnalyticsEvents[TEvent]]
): void {
  captureEvent(event, {
    ...(args[0] as Record<string, unknown> | undefined),
    page_area: pageArea(
      typeof location === 'undefined' ? '' : location.pathname,
    ),
  })
}

/** Which system this browser runs on. /install offers its file first. */
export function visitorOs(): VisitorOs {
  if (typeof navigator === 'undefined') return 'unknown'
  const ua = navigator.userAgent || ''
  const platform = navigator.platform || ''
  // iPads report as Macintosh but expose multi-touch, and they cannot run an
  // installer either.
  if (
    /android|iphone|ipod|ipad/i.test(ua) ||
    (/mac/i.test(platform) && navigator.maxTouchPoints > 1)
  ) {
    return 'mobile'
  }
  if (/win/i.test(platform) || /windows/i.test(ua)) return 'win'
  if (/linux|x11|cros/i.test(platform) || /linux|x11|cros/i.test(ua)) {
    return 'linux'
  }
  if (/mac/i.test(platform) || /mac os/i.test(ua)) return 'mac'
  return 'unknown'
}

// ── Delegated instrumentation ───────────────────────────────────────

/** Our own copy, but a heading can still be long; keep the label a label. */
const trim = (value: string | null | undefined, max = 80) =>
  (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function navLocation(el: Element): NavLocation {
  if (el.closest('.pds-menu-sheet')) return 'header-sheet'
  if (el.closest('.pds-drop')) return 'header-panel'
  const holder = el.closest<HTMLElement>('[data-nav-loc]')
  return (holder?.dataset.navLoc as NavLocation | undefined) ?? 'body'
}

function trackLink(anchor: HTMLAnchorElement) {
  const label =
    trim(anchor.getAttribute('aria-label')) ||
    // Of a tile only its name, not what it says and shows.
    trim((anchor.querySelector('.pds-tile-title') ?? anchor).textContent, 40)
  const location = navLocation(anchor)
  let url: URL
  try {
    url = new URL(anchor.href, window.location.href)
  } catch {
    return
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return
  if (url.host === window.location.host) {
    // Keep the hash: links like `/charts#play` and `/#features` go to a part of
    // a page, and without it every one of them reports as a click on the page.
    track('nav_clicked', {
      location,
      label,
      href: url.pathname + url.hash,
    })
    return
  }
  track('outbound_link_clicked', { domain: url.host, label, location })
}

/** Everything instrumented here is a real link or button, so a keyboard
 *  activation arrives as a click too and one listener covers both. */
function onActivate(target: Element) {
  const launch = target.closest('a[data-launch-terminal]')
  if (launch) {
    track('terminal_launched', {
      surface: launch.closest('[data-bar]')
        ? 'header-back'
        : launch.getAttribute('data-launch-terminal') || 'unknown',
    })
    return
  }

  const download = target.closest('a[data-os-download]')
  if (download) {
    track('download_clicked', {
      os: download.getAttribute('data-os') || 'unknown',
      surface: download.getAttribute('data-os-download') || 'unknown',
    })
    return
  }

  // The button of a code block. `data-copy` holds what it copies when that is
  // not the text on screen.
  const copy = target.closest('.pds-copy')
  if (copy) {
    const block = copy.closest<HTMLElement>('[data-pds="copy"]')
    const command =
      block?.dataset.copy ?? block?.querySelector('pre')?.innerText
    track('command_copied', {
      // The first two tokens name the tool without carrying a full URL.
      command: trim(command, 60).split(' ').slice(0, 2).join(' '),
    })
    return
  }
  // Both are native <details>, which open after the click, so `open` is still
  // the state we are leaving. Only the open direction is interesting: a close
  // is just tidying up.
  const summary = target.closest('summary')
  if (summary) {
    const details = summary.closest('details')
    if (!details || details.open) return
    if (details.matches('.pds-menu')) {
      const back = details.closest('[data-bar]')
      track('mobile_nav_opened', { from: back ? 'scroll' : 'top' })
    }
    if (details.matches('.pds-faq-item')) {
      track('faq_opened', { question: trim(summary.textContent, 90) })
    }
    return
  }

  const column = target.closest<HTMLElement>('.pds-column-button')
  if (column) {
    track('asset_class_opened', { asset: trim(column.textContent, 20) })
    return
  }

  if (target.closest('[data-docs-nav-toggle]')) {
    track('docs_drawer_opened')
    return
  }

  const anchor = target.closest<HTMLAnchorElement>('a[href]')
  if (anchor) trackLink(anchor)
}

// Reading depth. Thresholds fire once per page and are re-armed on every
// ClientRouter navigation. Passive + rAF-coalesced: the landing already runs
// parallax and reveal listeners on this event and none of them may be the
// reason a phone drops frames.
const DEPTHS = [25, 50, 75, 100] as const
let reached = new Set<number>()
let depthRaf = 0

function measureDepth() {
  depthRaf = 0
  const doc = document.documentElement
  const scrollable = doc.scrollHeight - window.innerHeight
  // A page shorter than the viewport has no depth to report; counting it as
  // 100% would make every legal page look like a page-turner.
  if (scrollable < 200) return
  const percent =
    ((window.scrollY + window.innerHeight) / doc.scrollHeight) * 100
  for (const depth of DEPTHS) {
    if (percent >= depth && !reached.has(depth)) {
      reached.add(depth)
      track('scroll_depth_reached', { depth })
    }
  }
}

declare global {
  interface Window {
    __plMarketingAnalyticsBound?: boolean
  }
}

if (typeof window !== 'undefined' && !window.__plMarketingAnalyticsBound) {
  window.__plMarketingAnalyticsBound = true

  registerProperties({ visitor_os: visitorOs() })

  document.addEventListener('click', (event) => {
    if (event.target instanceof Element) onActivate(event.target)
  })

  window.addEventListener(
    'scroll',
    () => {
      if (!depthRaf) depthRaf = requestAnimationFrame(measureDepth)
    },
    { passive: true },
  )
  document.addEventListener('astro:page-load', () => {
    reached = new Set()
  })
}
