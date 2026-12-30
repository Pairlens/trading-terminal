// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What every page of the site shares: its links, the top bar, the footer and the
// legal text.

export const SITE = {
  name: 'Pairlens',
  tagline: 'One free trading terminal for all your assets',
  description:
    'Trade crypto, US stocks and more with your choice of AI. Your exchange keys stay on your device. The code is public. Pairlens adds no commission.',
  url: 'https://pairlens.finance',
  repo: 'https://github.com/Pairlens/trading-terminal',
  github: 'https://github.com/Pairlens',
  chartsRepo: 'https://github.com/Pairlens/fast-financial-charts',
  connectorsRepo: 'https://github.com/Pairlens/fast-exchange-connectors',
  /**
   * The hosted terminal, and the site's first call to action: every "Launch in
   * browser" button points here. /install is the second one.
   */
  launchUrl: 'https://terminal.pairlens.finance',
  x: 'https://x.com/pairlens',
  contactEmail: 'hello@pairlens.finance',
} as const

export interface NavLink {
  label: string
  href: string
}

/** A page in a panel of the top bar. Its picture is in `HeaderPictures.tsx`, and
 * its colour comes from `lib/pages.ts`. */
export interface NavPage extends NavLink {
  text: string
  /** How wide its box is. Those of a panel come to twelve. */
  span: number
}

export interface NavGroup {
  label: string
  pages: ReadonlyArray<NavPage>
  more: ReadonlyArray<NavLink>
}

/** The top bar, on every page: what the terminal does, what is there for people
 * who build something with it, and two pages that need no panel. */
export const NAV: ReadonlyArray<NavLink | NavGroup> = [
  {
    label: 'Features',
    pages: [
      {
        label: 'Your AI',
        href: '/ai',
        text: 'The assistant inside Pairlens, on the AI you choose.',
        span: 5,
      },
      {
        label: 'Built-in browser',
        href: '/browser',
        text: 'X, YouTube and the news, next to your chart.',
        span: 4,
      },
      {
        label: 'Plugins',
        href: '/plugins',
        text: 'Exchanges, AIs and themes.',
        span: 3,
      },
    ],
    more: [
      { label: 'Everything it does', href: '/#features' },
      { label: 'On your phone', href: '/#phone' },
      { label: 'How it compares', href: '/compare' },
      { label: 'Download', href: '/install' },
      { label: "What's new", href: `${SITE.repo}/releases` },
    ],
  },
  {
    label: 'Developers',
    pages: [
      {
        label: 'MCP',
        href: '/mcp',
        text: 'Claude Code, Codex or your own agent works in the window on your screen.',
        span: 3.4,
      },
      {
        label: 'Headless',
        href: '/headless',
        text: 'Pairlens without a window, for scripts and servers.',
        span: 2.7,
      },
      {
        label: 'Charts',
        href: '/charts',
        text: 'Our charts, free in your app.',
        span: 3.3,
      },
      {
        label: 'Connectors',
        href: '/connectors',
        text: 'One free API for 17 exchanges.',
        // No less, or the box cuts the end of its name off.
        span: 2.6,
      },
    ],
    more: [
      { label: 'Make a plugin', href: '/plugins#make' },
      { label: 'Every command', href: '/docs/cli-reference' },
      { label: 'How it is built', href: '/docs/architecture' },
      { label: 'Source code', href: SITE.repo },
    ],
  },
  // Straight to the quickstart: /docs only redirects there.
  { label: 'Docs', href: '/docs/quickstart' },
  { label: 'Licensing', href: '/licensing' },
]

/** What has no place in the top bar, in one row above the legal text. */
export const FOOTER_LINKS = [
  { label: 'Download', href: '/install' },
  { label: 'Compare', href: '/compare' },
  { label: 'Changelog', href: `${SITE.repo}/releases` },
  { label: 'Affiliates', href: '/affiliates' },
  { label: 'Security', href: `${SITE.repo}/blob/main/SECURITY.md` },
  { label: 'Contributing', href: `${SITE.repo}/blob/main/CONTRIBUTING.md` },
  { label: 'X', href: SITE.x },
  { label: 'llms.txt', href: '/llms.txt' },
  { label: SITE.contactEmail, href: `mailto:${SITE.contactEmail}` },
] as const

/**
 * The legal links under the risk disclosure, on every page. Kept out of
 * `FOOTER_LINKS` on purpose: privacy and terms belong with the fine print,
 * where people look for them.
 */
export const FOOTER_LEGAL_LINKS = [
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms & Conditions', href: '/terms' },
  { label: 'Licensing', href: '/licensing' },
] as const

/**
 * Fine-print risk & liability disclaimer rendered in every footer (all pages).
 * Written to shield the project/contributors from liability and set out the
 * user's responsibilities under EU/US expectations for a self-custody,
 * source-available trading tool: not advice, no custody, risk warning + past-
 * performance, "as is"/no-warranty, verify-your-own-executions, and user-borne
 * tax/regulatory compliance. Not legal advice — have counsel review for your
 * jurisdiction before relying on it.
 */
export const LEGAL_DISCLAIMER = {
  heading: 'Risk disclosure & terms',
  body: [
    'Pairlens is source-available software, not a broker, exchange, custodian, or financial adviser. Nothing in or provided through the terminal is financial, investment, legal, or tax advice, or a solicitation or recommendation to buy or sell any asset. The terminal never takes custody of your funds, keys, or credentials; it connects directly from your own device to the third-party venues and services you choose. It places orders only as you instruct or allow it to, which includes any bot, workflow, or AI agent you permit to trade, and you are responsible for every order they place.',
    'Trading and investing carry risk. The value of your investments may rise or fall, and losses of some or all of the capital you invest may occur; digital assets in particular are highly volatile and may be illiquid. Past performance is no guarantee of future results.',
    'The terminal is provided free of charge, under a source-available license, on an "as is" and "as available" basis, without warranties or guarantees of any kind, whether express or implied. It is in active development and may contain errors; always confirm independently, on the exchange you are using, that each order has been executed as intended. To the fullest extent permitted by applicable law, the authors and contributors accept no liability for any loss or damage arising from your use of the terminal.',
    'You are solely responsible for your use of the terminal, for meeting your own tax obligations, and for complying with all laws and regulations that apply to you. The terminal is not directed at, and may not be used by, any person in any jurisdiction where such use would be contrary to law or regulation.',
  ],
} as const
