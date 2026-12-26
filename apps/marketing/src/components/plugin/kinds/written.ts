// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// A plugin that is the only one of its kind: its story holds the whole page.
import { maker, notTheirs } from './common'
import type { Drawn } from '../page'
import type { Kin } from './common'

export type Written = Omit<
  Drawn,
  'id' | 'slug' | 'name' | 'logo' | 'kind' | 'on' | 'maker' | 'desktopOnly'
>

export const written =
  (stories: Record<string, Written>, on?: Drawn['on']) =>
  ({ plugin, family, slug }: Kin): Drawn => {
    const { id, name, logo, desktopOnly = false } = plugin
    const story = stories[id]
    return {
      ...story,
      id,
      slug,
      name,
      logo,
      kind: family.kind,
      on: on ?? (family.on === 'cream' ? 'iris' : family.on),
      desktopOnly,
      launch: desktopOnly ? undefined : story.launch,
      maker: maker(id),
      faq: [
        ...story.faq,
        name === 'Memecoin Feed' ? [] : notTheirs(name),
      ].flat(),
    }
  }
