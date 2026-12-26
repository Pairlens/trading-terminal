// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The page of a community plugin, made from the two files its author sent in
// (apps/registry/community/<id>). Nobody writes anything by hand: once a plugin
// is merged it has a page to share. What the author wrote is shown as text, and
// the only way out of the page is to the folder with the code.
import { themeMark } from '../plugins/themes'
import { list, mayDo } from './kinds/common'
import type { Named, PluginPage } from './page'
import { SITE } from '@/lib/site'

/** What the page reads of `manifest.json`. */
export interface CommunityManifest {
  id: string
  name: string
  version: string
  author: string
  capabilities: ReadonlyArray<{ id: string }>
  network?: { hosts?: ReadonlyArray<string> }
  theme?: {
    previewColors?: {
      light: ReadonlyArray<string>
      dark: ReadonlyArray<string>
    }
  }
  contributes?: {
    panels?: ReadonlyArray<{
      label: Readonly<Record<string, string>>
      description?: Readonly<Record<string, string>>
      requires?: ReadonlyArray<string>
    }>
  }
}

/** What it reads of `store.json`. */
export interface CommunityStore {
  githubUser: string
  tagline: string
  longDescription?: string
}

export interface CommunityPlugin {
  manifest: CommunityManifest
  store: CommunityStore
}

/** The namespace of our own examples. */
const OURS = 'pairlens'
export const isOurs = ({ store }: CommunityPlugin) => store.githubUser === OURS

/** An author's words in our punctuation: no long dashes, and a full stop. */
export function tidy(text: string): string {
  const said = text
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2')
    .replace(/\s*[–—]\s*/g, ', ')
    .trim()
  return /[.!?]$/.test(said) ? said : `${said}.`
}

/** As much of it as a search result shows, ending on a whole word. */
function clip(text: string, most: number): string {
  if (text.length <= most) return text
  return `${text.slice(0, most - 3).replace(/\s+\S*$/, '')}...`
}

const isColor = (color: string) => /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color)

/** A theme says its colours: the main one first, the background last. */
function palette({ theme }: CommunityManifest) {
  const { light = [], dark = [] } = theme?.previewColors ?? {}
  return [
    { name: 'Dark', colors: dark.filter(isColor) },
    { name: 'Light', colors: light.filter(isColor) },
  ].filter(({ colors }) => colors.length > 1)
}

export function logoOf(manifest: CommunityManifest): string {
  const [colors] = palette(manifest).map((it) => it.colors)
  if (!colors) return '/logos/community-plugin.svg'
  return themeMark({
    ground: colors.at(-1)!,
    up: colors[0],
    down: colors[2] ?? colors[1],
    text: '#ffffff',
  })
}

/** What a link to its page needs, like `linkTo` for our own plugins. */
export const COMMUNITY_COLOR = 'magenta'
export const linkToCommunity = ({ id, name }: CommunityManifest) => ({
  href: `/plugins/community/${id}`,
  'data-page': name,
  'data-page-on': COMMUNITY_COLOR,
})

export function communityPage(plugin: CommunityPlugin): PluginPage {
  const { manifest, store } = plugin
  const { id, name, version, contributes, theme } = manifest
  const hosts = manifest.network?.hosts ?? []
  const panels = contributes?.panels ?? []
  const ours = isOurs(plugin)
  const seesPair = panels.some(({ requires }) =>
    requires?.includes('workspace:active-pair'),
  )
  const tagline = tidy(store.tagline)
  const facts: ReadonlyArray<Named> = [
    {
      name: hosts.length > 1 ? 'The sites it talks to' : 'The site it talks to',
      text: hosts.length
        ? `${list(hosts)}. You see that before you install it, and it cannot connect to anything else.`
        : 'None. It works without the internet, and it could not connect to anything if it tried.',
    },
    {
      name: 'What it sees of you',
      text: seesPair
        ? 'The pair on your screen, once you allow it. Never your keys, your balance, your positions or your orders.'
        : 'Nothing. Not your keys, not your balance, not your positions and not your orders.',
    },
    {
      name: 'Who checked it',
      text: 'Automated checks, before it got into the Plugin Store. Its code is public for anyone to read, but nobody audited it line by line. If an update wants more, it has to ask you.',
    },
  ]

  return {
    id,
    slug: id,
    address: linkToCommunity(manifest).href,
    name,
    fullName: name,
    version,
    author: ours ? undefined : store.githubUser,
    logo: logoOf(manifest),
    kind: 'Community plugin',
    on: COMMUNITY_COLOR,
    desktopOnly: false,
    launch: `/plugins?manage=${id}`,
    ask: 'What did the community make?',
    lead: tagline,
    title: clip(`${name}: a community plugin | Pairlens`, 62),
    description: [
      'A free community plugin for the Pairlens trading terminal.',
      'It runs in a sandbox, and its code is public.',
    ].reduce(
      (said, next) =>
        said.length + next.length < 158 ? `${said} ${next}` : said,
      clip(tagline, 158),
    ),
    gives: store.longDescription
      ? {
          question: 'What does it do?',
          answer: ours ? 'It shows how.' : 'In their words.',
          lead: tidy(store.longDescription),
          cards: [],
        }
      : undefined,
    palette: theme ? palette(manifest) : undefined,
    panels: panels.length
      ? {
          question: 'What does it add?',
          answer: `${panels.length} ${panels.length === 1 ? 'panel' : 'panels'}.`,
          list: panels.map(({ label, description }) => ({
            name: tidy(label.en ?? name).replace(/\.$/, ''),
            text: description?.en ? tidy(description.en) : '',
          })),
        }
      : undefined,
    promises: {
      question: 'What can it touch?',
      answer: 'Not your money.',
      on: 'cyan',
      facts,
    },
    steps: {
      question: 'How do I get it?',
      answer: 'Three clicks.',
      steps: [
        {
          title: 'Open the Plugin Store',
          text: 'It is the plug in the left bar of the terminal. The button at the top of this page takes you straight there.',
        },
        {
          title: `Find ${name}`,
          text: 'Community plugins say so on their card, so you always know which ones are not from us.',
        },
        {
          title: 'Read the sheet, then install',
          text: 'It lists who made it, the panels it adds and every site it can connect to. Nothing runs before you say yes.',
        },
      ],
      guide: {
        label: 'How the sandbox works',
        href: '/docs/community-plugin-security',
      },
    },
    maker: {
      answer: ours ? 'We did.' : 'Not us.',
      text: ours
        ? 'The people who make the terminal, as an example for everybody else. It is a community plugin like any other, with the same checks and the same sandbox. Copy its folder, and start from something that works.'
        : `${store.githubUser} on GitHub did, who is not one of the people who make Pairlens. Read the code before you install it, or ask somebody who can. That is why all of it is public.`,
      rows: [
        { name: 'On GitHub', value: store.githubUser },
        {
          name: 'It may',
          value: manifest.capabilities.length
            ? mayDo(manifest.capabilities.map((it) => it.id))
            : `Draw its panels${hosts.length ? ` with what it reads from ${list(hosts)}` : ''}`,
        },
        { name: 'It never', value: 'Trades, or reads your keys' },
        { name: 'Version', value: version },
        { name: 'License', value: 'FSL-1.1, Apache 2.0 after two years' },
      ],
      code: `${SITE.repo}/tree/main/apps/registry/community/${id}`,
      own: '/docs/submit-a-community-plugin',
    },
    faq: [
      {
        question: 'What is a community plugin?',
        answer:
          'A plugin that somebody outside of our team wrote and sent in on GitHub. It passes automated checks, we build it from its public code, and the terminal keeps it in a sandbox for as long as you have it.',
      },
      {
        question: `Does ${name} cost anything?`,
        answer:
          'No. Everything in the Plugin Store is free, and so is the terminal.',
      },
      {
        question: 'How do I get rid of it?',
        answer:
          'Open Plugins in the terminal, find it under Installed and remove it. Its panels leave your boards with it.',
      },
      {
        question: 'Can I send in my own?',
        answer:
          'Yes. It is a folder and a pull request on GitHub. Once it is merged it is in the Plugin Store, and it gets a page like this one.',
      },
    ],
    near: theme
      ? ['emerald-matrix', 'arctic-blue', 'royal-violet', 'pairlens-community']
      : [
          'pairlens-core',
          'user-indicators',
          'pairlens-intelligence',
          'pairlens-community',
        ],
  }
}
