// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What every page of the site shares: its links, the top bar, the footer and the
// legal text.

export const SITE = {
  name: 'Pairlens',
  tagline:
    'The local-first AI trading terminal. Your keys. Your machine. Your AI. Your rules.',
  description:
    'A free, source-available, AI-native trading terminal. Run it in your browser or install it on your desktop, and trade crypto and stocks on 15+ exchanges, brokers and DEXs. Your keys, any venue, any country. No middleman, no lock-in.',
  url: 'https://pairlens.finance',
  repo: 'https://github.com/Pairlens/trading-terminal',
  chartsRepo: 'https://github.com/Pairlens/fast-financial-charts',
  /**
   * The hosted terminal, and the site's first call to action: every "Launch in
   * browser" button points here. /install is the second one.
   */
  launchUrl: 'https://terminal.pairlens.finance',
  x: 'https://x.com/pairlens',
} as const

/** The links of the top bar, on every page. */
export const NAV = [
  { label: 'Features', href: '/#features' },
  { label: 'Your AI', href: '/ai' },
  { label: 'Plugins', href: '/plugins' },
  { label: 'Charts', href: '/charts' },
  { label: 'Licensing', href: '/licensing' },
  // Deep-link straight to the quickstart: /docs is a static meta-refresh
  // redirect page, and routing through it flashes a blank page mid-navigation.
  { label: 'Docs', href: '/docs/quickstart' },
] as const

/** What has no place in the top bar, in one row above the legal text. */
export const FOOTER_LINKS = [
  { label: 'Download', href: '/install' },
  { label: 'Changelog', href: `${SITE.repo}/releases` },
  { label: 'Affiliates', href: '/affiliates' },
  { label: 'Security', href: `${SITE.repo}/blob/main/SECURITY.md` },
  { label: 'Contributing', href: `${SITE.repo}/blob/main/CONTRIBUTING.md` },
  { label: 'X', href: SITE.x },
  { label: 'llms.txt', href: '/llms.txt' },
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
    'Pairlens is source-available software, not a broker, exchange, custodian, or financial adviser. Nothing in or provided through the terminal is financial, investment, legal, or tax advice, or a solicitation or recommendation to buy or sell any asset. The terminal never takes custody of your funds, keys, or credentials and places no trades on your behalf; it connects directly from your own device to the third-party venues and services you choose.',
    'Trading and investing carry risk. The value of your investments may rise or fall, and losses of some or all of the capital you invest may occur; digital assets in particular are highly volatile and may be illiquid. Past performance is no guarantee of future results.',
    'The terminal is provided free of charge, under a source-available license, on an "as is" and "as available" basis, without warranties or guarantees of any kind, whether express or implied. It is in active development and may contain errors; always confirm independently, on the exchange you are using, that each order has been executed as intended. To the fullest extent permitted by applicable law, the authors and contributors accept no liability for any loss or damage arising from your use of the terminal.',
    'You are solely responsible for your use of the terminal, for meeting your own tax obligations, and for complying with all laws and regulations that apply to you. The terminal is not directed at, and may not be used by, any person in any jurisdiction where such use would be contrary to law or regulation.',
  ],
} as const
