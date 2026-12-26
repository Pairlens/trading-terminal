// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { getCollection, getEntry } from 'astro:content'
import type { CommunityPlugin } from '@/components/plugin/community'
import { isOurs } from '@/components/plugin/community'

/** Every community plugin in the registry, our own examples first. */
export async function communityPlugins(): Promise<Array<CommunityPlugin>> {
  const manifests = await getCollection('communityManifests')
  const plugins = await Promise.all(
    manifests.map(async ({ id, data }) => {
      const store = await getEntry('communityStores', id)
      if (!store) throw new Error(`${id} has a manifest and no store.json`)
      return { manifest: data, store: store.data }
    }),
  )
  return plugins.sort(
    (a, b) =>
      Number(isOurs(b)) - Number(isOurs(a)) ||
      a.manifest.name.localeCompare(b.manifest.name, 'en'),
  )
}
