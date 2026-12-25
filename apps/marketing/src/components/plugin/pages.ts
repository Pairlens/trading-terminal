// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The page of every plugin that ships with the terminal.
import { FAMILIES, slugOf } from '../plugins/catalog'
import { ai } from './kinds/ai'
import { factsOf } from './kinds/common'
import { chain } from './kinds/chain'
import { exchange } from './kinds/exchange'
import { futures } from './kinds/futures'
import { pack } from './kinds/pack'
import { theme } from './kinds/theme'
import { written } from './kinds/written'
import { CHAINS } from './stories/chains'
import { FUTURES } from './stories/futures'
import { SERVICES } from './stories/services'
import { VENUES } from './stories/venues'
import type { Family } from '../plugins/catalog'
import type { Kin } from './kinds/common'
import type { Drawn, PluginPage } from './page'

type Draw = (kin: Kin) => Drawn

const alone = written({ ...SERVICES, ...VENUES })

/** Which kind of page a plugin gets. */
function kindOf(id: string, family: Family): Draw {
  if (family === FAMILIES.exchanges) return exchange
  if (family === FAMILIES.ai) return ai
  if (family === FAMILIES.themes) return theme
  if (id in FUTURES) return futures
  if (id in CHAINS) return chain
  if (id in SERVICES || id in VENUES) return alone
  return pack
}

const EVERY: ReadonlyArray<Family> = Object.values(FAMILIES)

export const PAGES: ReadonlyArray<PluginPage> = EVERY.flatMap((family) =>
  family.plugins.map((plugin) => {
    const slug = slugOf(plugin.id)
    const { name, version } = factsOf(plugin.id)
    return {
      ...kindOf(plugin.id, family)({ plugin, family, slug }),
      address: `/plugins/${slug}`,
      fullName: name,
      version,
    }
  }),
)
