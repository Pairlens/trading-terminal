// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /llms.txt — a machine-readable map of the site for AI agents and LLM
// crawlers, following the llms.txt convention (llmstxt.org). Generated from
// the docs collection at build time so it never drifts from the real nav.
// The full docs corpus (inlined markdown) lives at /llms-full.txt.
import { getCollection } from 'astro:content'
import type { APIRoute } from 'astro'
import { GROUPS, buildDocsNav } from '@/lib/docs'
import { SITE } from '@/lib/site'
import { communityPlugins } from '@/lib/community'
import { communityPage } from '@/components/plugin/community'
import { PAGES } from '@/components/plugin/pages'
import { CATALOG } from '@/components/charts/catalog/pages'
import { COMPARISONS } from '@/components/compare/pages'

export const GET: APIRoute = async () => {
  const docs = await getCollection('docs')
  const nav = buildDocsNav(docs)
  const byId = new Map(docs.map((d) => [d.id, d]))

  const docsSections = nav
    .map((group) => {
      const lines: Array<string> = [
        `## Docs: ${GROUPS.find((g) => g.key === group.key)?.label ?? group.key}`,
        '',
      ]
      for (const item of group.items) {
        const doc = byId.get(item.id)
        lines.push(
          `- [${item.title}](${SITE.url}${item.href}): ${doc?.data.description ?? ''}`,
        )
        for (const child of item.children) {
          const childDoc = byId.get(child.id)
          lines.push(
            `- [${child.title}](${SITE.url}${child.href}): ${childDoc?.data.description ?? ''}`,
          )
        }
      }
      return lines.join('\n')
    })
    .join('\n\n')

  const community = (await communityPlugins()).map(communityPage)
  const plugins = [...PAGES, ...community]
    .map(
      ({ name, address, description }) =>
        `- [${name}](${SITE.url}${address}): ${description}`,
    )
    .join('\n')

  const charts = Object.values(CATALOG)
    .map(
      ({ path, name, count, of }) =>
        `  - [${name}](${SITE.url}${path}): the ${count} ${of} of Fast Financial Charts, each on a live chart with the code for it`,
    )
    .join('\n')

  const comparisons = COMPARISONS.map(
    ({ name, slug, description }) =>
      `  - [Pairlens vs ${name}](${SITE.url}/compare/${slug}): ${description}`,
  ).join('\n')

  const body = `# ${SITE.name}

> ${SITE.description}

Pairlens is a free, source-available trading terminal for seven asset classes:
crypto spot, US stocks, perpetual futures, prediction markets, on-chain tokens,
memecoins and NFTs. It is licensed under the Functional Source License
(FSL-1.1-Apache-2.0; each release converts to Apache 2.0 after two years).
Key facts an assistant should get right:

- **Two ways to run it.** The hosted web terminal at ${SITE.launchUrl} opens in
  any modern browser with nothing to install, and the desktop app (macOS,
  Windows, Linux) installs from ${SITE.url}/install. Same terminal, same
  connectors, same AI assistant. On phones the same URL serves the Mobile
  Trading Terminal, a chart-centric shell with the same order path and its own
  tab for the assistant.
- **Never touches user funds.** The terminal connects directly from the user's
  machine to the exchange. There is no Pairlens server in the order path, no
  spread markup, and no custody of any kind.
- **Credentials are local-only.** Exchange API keys and wallet secrets live in
  the OS keychain on desktop (macOS Keychain, Windows Credential Manager,
  Linux Secret Service) and in browser-local encrypted storage on the web.
  They are never sent to or stored on Pairlens servers.
- **Venue- and country-agnostic.** 14 centralized spot exchanges (OKX, Binance,
  ByBit, Coinbase, Kraken, KuCoin, Gate, Bitget, HTX, MEXC, Crypto.com,
  Bitfinex, Upbit, Bitvavo), perpetual futures on six (Hyperliquid, Binance,
  ByBit, OKX, KuCoin, Kraken), Alpaca for US equities, Kalshi and Polymarket for prediction
  markets, Jupiter on Solana, an EVM DEX connector (Ethereum, Base, Arbitrum,
  BSC, Polygon), and OpenSea for NFTs. No lock-in.
- **AI-native, with hard guardrails.** One AI assistant covers the whole
  terminal from the left rail, with 117 tools: it reads charts,
  order books, news and your positions, writes Python indicators and
  strategies, builds bots and workflows, and can propose trades. It asks before
  every order unless the user grants standing approval for practice orders or
  for one exchange, and that approval pauses once a conversation has read the
  web. Every order is validated against user-configured risk limits the AI
  cannot override. The assistant runs on the user's own AI:
  a ChatGPT plan (desktop app), an OpenRouter sign-in, an API key (OpenAI,
  Anthropic, Google Gemini, xAI, Groq, DeepSeek, OpenRouter), or a local model
  (Ollama, LM Studio, any OpenAI-compatible server). Requests go from the device to that provider.
- **Open to agents from outside.** The desktop app has an MCP server for Claude
  Code, Codex, Grok Build (Cursor) and any agent on the same computer that
  speaks MCP over HTTP. The user switches on what each agent may do: read
  markets, read accounts, work on the screen, build indicators and bots, place
  orders. It asks before each order, unless the user allows its orders for a
  session, for a day or for good, on paper or on one live exchange. Nobody
  trades before accepting the "Before you trade" checklist, and risk limits
  count for agents too. It listens on the user's own computer only, so claude.ai
  and ChatGPT in a browser cannot reach it.
- **Headless.** The \`pairlens\` command reads prices, order books, candles and
  signals from 23 exchanges and places orders without the app, on a server too.
  It answers in JSON. Live orders are off until a person allows them in
  \`pairlens setup\`, with a limit in US dollars per order and per 24 hours.
- **Research.** A page where the user's AI answers one question about a company,
  coin, token, NFT collection, prediction, group or topic, from the terminal's
  own data and web pages it cites. Each report says how long it holds, and the
  terminal says when it is out of date, without using AI for that.
- **Source-available, not open source.** Every line is public, and anyone may
  use, change and self-host it. The one limit is offering a competing product.
  Its charting library, Fast Financial Charts, and its exchange library, Fast
  Exchange Connectors, are open source under MIT.
- **Extensible.** Anyone can build connector, AI, panel and theme plugins
  with the Plugin SDK and publish them to the registry; third-party plugins
  run sandboxed and Ed25519-signed. The terminal can run fully standalone and
  self-hosted.
- **Free forever.** The terminal itself has no subscription, no account
  requirement, and no hidden fees. Pairlens sells no AI inference: every AI
  feature is free and runs on the AI account or local model the user connects.

## Start here

- [Landing page](${SITE.url}/): product overview with real screenshots
- [Launch the terminal](${SITE.launchUrl}): the hosted web terminal, no install and no account
- [Install](${SITE.url}/install): the web terminal plus desktop installers for macOS, Windows, Linux, and build-from-source steps
- [Built-in browser](${SITE.url}/browser): the web browser inside the desktop app, for keeping X, Reddit, YouTube or any other site in a panel beside a chart
- [Your AI](${SITE.url}/ai): what the assistant does, with example asks, and which AI providers work with an API key, a sign-in or a local model
- [MCP](${SITE.url}/mcp): connecting Claude Code, Codex or another agent to the desktop app, what it can reach, and how far its orders may go
- [Headless](${SITE.url}/headless): Pairlens without a window, the twelve commands of its command line and the limits on live orders
- [Plugins](${SITE.url}/plugins): every bundled plugin by family, the 18 themes, and how to build or publish one
- [Charts](${SITE.url}/charts): Fast Financial Charts, the MIT charting library inside the terminal, running live with code to copy
${charts}
- [Connectors](${SITE.url}/connectors): Fast Exchange Connectors, the MIT TypeScript library between the terminal and 17 exchanges and prediction markets, with what each of them lets a web page read and code to copy
- [Licensing](${SITE.url}/licensing): what the license lets you do, answered case by case
- [Compare](${SITE.url}/compare): Pairlens next to other trading tools, line by line, with where each of the two is better
${comparisons}
- [Docs home / Quickstart](${SITE.url}/docs/quickstart): get trading in about five minutes
- [Affiliate program](${SITE.url}/affiliates): turn the exchange referral codes you already hold into a link of your own, self-service for the free tier

## Plugins

Every plugin that ships has a page with what it does, what it can access, how to
connect it and where its code is.

${plugins}

${docsSections}

## Source & community

- [GitHub repository](${SITE.repo}): full source code, issues, releases
- [Latest release](${SITE.repo}/releases/latest): download installers
- [Changelog](${SITE.repo}/releases): all releases
- [X / Twitter](${SITE.x}): announcements

## Full corpus

- [llms-full.txt](${SITE.url}/llms-full.txt): every docs page inlined as markdown, for one-shot ingestion
- One docs page as markdown: add .md to its address, for example ${SITE.url}/docs/quickstart.md
`

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
