// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What one plugin's page holds. The words that only fit one plugin are written
// by hand (./stories), the numbers come from the terminal's own code
// (../plugins/facts.ts), and each kind of plugin puts the two together its own
// way (./kinds). `pages/plugins/[slug].astro` draws the result.
import type { Field, GroundName } from '@pairlens/design-system/classes'
import type { Board } from '../plugins/facts'

/** A photo of the real terminal in `public/screens/plugins`. */
export interface Photo {
  src: string
  alt: string
  width: number
  height: number
  /** What it is and when it was taken. */
  caption?: string
}

/** A clip from `public/screens`, for the few plugins that have one. */
export interface Film {
  clip: string
  label: string
  caption: string
  /** A phone sees a corner of the film. The left one, unless the best of it
   * happens on the right. */
  onPhones?: 'right'
}

export interface Card {
  title: string
  text?: string
  tags?: ReadonlyArray<string>
  photo?: Photo
  /** Columns out of twelve. */
  span: number
  hue: Field
}

export interface Question {
  question: string
  answer: string
}

export interface Named {
  name: string
  text: string
}

/** Tiles under a big answer: what the plugin gives you. */
export interface Gives extends Question {
  lead?: string
  cards: ReadonlyArray<Card>
}

export interface Steps extends Question {
  steps: ReadonlyArray<{ title: string; text: string }>
  photo?: Photo
  /** Where to read on. */
  guide?: { label: string; href: string }
}

/** Three promises, each with a sentence of proof. */
export interface Promises extends Question {
  on: GroundName
  facts: ReadonlyArray<Named>
}

/** Where its code is and who wrote it. */
export interface Maker {
  /** "Built by Pairlens." */
  answer: string
  text: string
  rows: ReadonlyArray<{ name: string; value: string }>
  code: string
  /** The guide to making one like it. */
  own?: string
}

/** What a handwritten story holds. */
export interface Story {
  /** The question that the plugin's name answers. */
  ask: string
  /** The paragraph under the name. Never longer than three sentences. */
  lead: string
  /** For search engines: 60 letters, and 155. */
  title: string
  description: string
  faq: ReadonlyArray<Question>
  /** Ids of plugins it is good company for. */
  near: ReadonlyArray<string>
}

/** What one kind of plugin puts together. */
export interface Drawn extends Story {
  id: string
  /** The last part of its address. */
  slug: string
  name: string
  logo: string
  kind: string
  /** The colour it opens on: one of the six, or a theme's own. */
  on: Field | `#${string}`
  /** Its address inside the terminal, or nothing where it needs the app. */
  launch?: string
  desktopOnly: boolean
  shown?: Photo | Film
  /** The two photos of a theme. */
  looks?: { dark: Photo; light: Photo }
  /** Six requests to try, for a plugin that brings an AI. */
  asks?: boolean
  gives?: Gives
  /** Every panel it brings. */
  panels?: Question & { list: ReadonlyArray<Named> }
  /** The ready-made boards it comes with, drawn in miniature. */
  boards?: Question & { list: ReadonlyArray<Board & { text: string }> }
  steps?: Steps
  promises?: Promises
  maker: Maker
}

export interface PluginPage extends Drawn {
  /** The path of the page. */
  address: string
  /** What the terminal calls it. */
  fullName: string
  version: string
  /** Who wrote it on GitHub, when it was not us. */
  author?: string
  /** The colours of a community theme, which has no photos. */
  palette?: ReadonlyArray<{ name: string; colors: ReadonlyArray<string> }>
}

export const isFilm = (shown: Photo | Film): shown is Film => 'clip' in shown

/** The six colours, for what cannot read a stylesheet: the bars of a phone's
 * browser, and the picture of a shared link. */
export const HEX: Record<Field, string> = {
  iris: '#929bf5',
  gold: '#ddb049',
  green: '#40c786',
  cyan: '#53cae1',
  orange: '#ef852e',
  magenta: '#d58be6',
}
