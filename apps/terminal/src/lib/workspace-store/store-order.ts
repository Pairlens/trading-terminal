// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The order desks stand in, in the store.
 *
 * The catalog lists them by where they came from, which put twenty spot desks
 * in a row and everything else below the fold. Here they are dealt out one
 * class at a time, the featured ones of each class first, so the first screen
 * shows what the terminal can be. Desks other people shared are mixed in, the
 * most copied first, one after every three of ours.
 */
import { deskClass } from './desk-hue'
import type { AssetClass, WorkspaceTemplate } from './types'

const OURS_PER_SHARED = 3

const popularity = (template: WorkspaceTemplate) =>
  (template.community?.installs ?? 0) + (template.community?.favorites ?? 0)

export function storeOrder(
  templates: ReadonlyArray<WorkspaceTemplate>,
): Array<WorkspaceTemplate> {
  const shared = templates
    .filter((t) => t.origin === 'community')
    .sort((a, b) => popularity(b) - popularity(a))

  const byClass = new Map<AssetClass, Array<WorkspaceTemplate>>()
  const ours = templates
    .filter((t) => t.origin !== 'community')
    .sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false))
  for (const template of ours) {
    const cls = deskClass(template.facets.assetClasses)
    const group = byClass.get(cls)
    if (group) group.push(template)
    else byClass.set(cls, [template])
  }

  const dealt: Array<WorkspaceTemplate> = []
  const groups = [...byClass.values()]
  for (let round = 0; dealt.length < ours.length; round++) {
    for (const group of groups) {
      const template = group[round]
      if (template) dealt.push(template)
    }
  }

  const out: Array<WorkspaceTemplate> = []
  dealt.forEach((template, i) => {
    out.push(template)
    if ((i + 1) % OURS_PER_SHARED === 0) {
      const next = shared.shift()
      if (next) out.push(next)
    }
  })
  return [...out, ...shared]
}
