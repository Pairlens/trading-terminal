// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { BUILTIN_WORKSPACE_TEMPLATES } from '../catalog'
import { deskClass } from '../desk-hue'
import { storeOrder } from '../store-order'
import type { WorkspaceTemplate } from '../types'

const shared = (id: string, installs: number): WorkspaceTemplate => ({
  ...BUILTIN_WORKSPACE_TEMPLATES[0],
  id,
  origin: 'community',
  community: {
    submissionId: id,
    providerId: 'pairlens-community',
    installs,
    favorites: 0,
    mine: false,
    faved: false,
    createdAt: 0,
  },
})

describe('the order of the store', () => {
  test('keeps every desk, once', () => {
    const all = [...BUILTIN_WORKSPACE_TEMPLATES, shared('a', 1), shared('b', 9)]
    const ordered = storeOrder(all)
    expect(ordered.map((t) => t.id).sort()).toEqual(all.map((t) => t.id).sort())
  })

  test('starts with one desk of each class', () => {
    const classes = new Set(
      BUILTIN_WORKSPACE_TEMPLATES.map((t) => deskClass(t.facets.assetClasses)),
    )
    const first = storeOrder(BUILTIN_WORKSPACE_TEMPLATES)
      .slice(0, classes.size)
      .map((t) => deskClass(t.facets.assetClasses))
    expect(new Set(first)).toEqual(classes)
  })

  test('mixes shared desks in, the most copied first', () => {
    const ordered = storeOrder([
      shared('quiet', 2),
      shared('loved', 80),
      ...BUILTIN_WORKSPACE_TEMPLATES,
    ])
    expect(ordered[3].id).toBe('loved')
    expect(ordered[7].id).toBe('quiet')
  })
})
