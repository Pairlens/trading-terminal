// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the pages of every kind of plugin share.
import { FACTS } from '../../plugins/facts'
import type { Facts } from '../../plugins/facts'
import type { Family, Plugin } from '../../plugins/catalog'
import type { Maker, Photo, Question } from '../page'
import { SITE } from '@/lib/site'

export const factsOf = (id: string): Facts => {
  const facts = FACTS[id]
  if (!facts) throw new Error(`No facts about ${id}. Run bun run facts.`)
  return facts
}

/** 1341 -> "1,341" */
export const count = (value: number) => value.toLocaleString('en-US')

/** "Kraken, OKX and Gate.io" */
export function list(names: ReadonlyArray<string>, last = 'and'): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} ${last} ${names.at(-1)}`
}

const SMALL = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
]
export const spelled = (value: number) => SMALL[value] ?? String(value)
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

const UNITS: Record<string, string> = {
  m: 'minute',
  h: 'hour',
  d: 'day',
  w: 'week',
  M: 'month',
}
/** "15m" -> "15 minutes", "1M" -> "1 month" */
export function timeframe(short: string): string {
  const amount = short.slice(0, -1)
  const unit = UNITS[short.slice(-1)]
  return `${amount} ${unit}${amount === '1' ? '' : 's'}`
}

/** "2026-12-25" -> "25 December 2026" */
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

/** When the photos were taken. */
export const taken = day('2026-12-25')

/** A photo of the terminal, by the name of its file. */
export const photo = (
  name: string,
  alt: string,
  [width, height]: readonly [number, number],
  caption?: string,
): Photo => ({
  src: `/screens/plugins/${name}.webp`,
  alt,
  width,
  height,
  caption,
})
/** The whole window, and three close-ups from its right side. */
export const WINDOW = [2100, 1260] as const
export const LADDER = [840, 472] as const
export const BOOK = [840, 670] as const
export const TICKET = [840, 980] as const

/** What a capability lets a plugin show, and what it lets it do. */
const SHOWS: Record<string, string> = {
  'market-data:candles': 'charts',
  'market-data:ticker': 'live prices',
  'market-data:orderbook': 'order books',
  'market-data:trades': 'live trades',
  'market-data:pool-stats': 'the figures of a pool',
  'market-data:events': 'questions and their odds',
  'market-data:nft': 'NFT collections',
  'market-data:launchpad': 'new launches',
  'market-data:session': 'trading hours',
  'market-data:funding': 'funding rates',
  'market-data:liquidations': 'liquidations',
  'market-data:options': 'what options expect',
  'market-data:bridge': 'prices for a transfer',
  'market-data:symbol-logo': 'logos',
  'market-data:discovery': 'lists of markets',
  'workspace-store:catalog': 'shared boards',
}
const DOES: Record<string, string> = {
  'trading:orders': 'send your orders',
  'trading:balances': 'read your balance',
  'trading:positions': 'read your positions',
  'trading:bridge': 'move your coins to another chain',
  'ai:inference': 'answer for the assistant',
  'ai:web-search': 'search the web for the assistant',
  'rpc:solana': 'read from Solana and send to it',
  'theme:override': 'change the colors of the terminal',
  'chart:indicator': 'add indicators to the charts',
  'workflow:step-types': 'add steps to workflows',
}

/** "Show charts and live prices, and send your orders", from its manifest. */
export function mayDo(can: ReadonlyArray<string>): string {
  const shows = can.flatMap((it) => SHOWS[it] ?? [])
  const does = can.flatMap((it) => DOES[it] ?? [])
  if (shows.length + does.length === 0) {
    return 'Draw its panels. The prices in them come from other plugins'
  }
  const all = [...(shows.length ? [`show ${list(shows)}`] : []), ...does]
  return capital(all.length > 2 ? list(all) : all.join(' and '))
}

export const maker = (
  id: string,
  { by, answer }: { by?: string; answer?: string } = {},
): Maker => {
  const { name, version, code, can } = factsOf(id)
  return {
    answer: answer ?? 'Built by Pairlens.',
    text:
      by ??
      'This plugin comes free with Pairlens. Switch it off to hide it from the terminal menus.',
    rows: [
      { name: 'It may', value: mayDo(can) },
      ...(can.includes('trading:orders')
        ? [{ name: 'It never', value: 'Withdraws. There is no code for it' }]
        : []),
      { name: 'In the terminal', value: name },
      { name: 'Version', value: version },
      { name: 'License', value: 'FSL-1.1, Apache 2.0 after two years' },
    ],
    code: `${SITE.repo}/tree/main/${code}`,
  }
}

/** Nobody should think that a company behind a logo made its plugin. */
export const notTheirs = (name: string, thing = 'API'): Question => ({
  question: `Is this an official ${name} product?`,
  answer: `No. Pairlens is an independent terminal, and this plugin talks to the public ${thing} of ${name}. We are not part of ${name}, and its name and logo belong to it.`,
})

export function whereItRuns(
  name: string,
  plugin: Pick<Plugin, 'desktopOnly' | 'tradesOnDesktop'> = {},
): Question {
  if (plugin.desktopOnly) {
    return {
      question: `Does ${name} work in the browser?`,
      answer: `Only in the desktop app, which is free for Mac, Windows and Linux. ${name} does not answer requests that come from another web page, and the app talks to it directly.`,
    }
  }
  if (plugin.tradesOnDesktop) {
    return {
      question: `Does ${name} work in the browser?`,
      answer: `Its charts, order book and trades do. To connect your account and place orders you need the desktop app, which is free for Mac, Windows and Linux, because ${name} lets no web page into an account.`,
    }
  }
  return {
    question: `Do I need to install anything for ${name}?`,
    answer: `No. It works in the browser version of Pairlens and in the desktop app, and the plugin is already in both.`,
  }
}

export interface Kin {
  plugin: Plugin
  family: Family
  slug: string
}
