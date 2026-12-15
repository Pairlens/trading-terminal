// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The host never imports Remote DOM: `schema.ts` mirrors its wire constants.
 * This pins the mirror to the installed package, so an upgrade that
 * renumbers a record type fails here instead of desynchronising the sides.
 */
import { describe, expect, test } from 'bun:test'
import * as remote from '@remote-dom/core'

import * as schema from '../schema'

describe('Remote DOM wire constants', () => {
  test('match the installed @remote-dom/core', () => {
    expect(schema.NODE_TYPE_ELEMENT).toBe(remote.NODE_TYPE_ELEMENT)
    expect(schema.NODE_TYPE_TEXT).toBe(remote.NODE_TYPE_TEXT)
    expect(schema.NODE_TYPE_COMMENT).toBe(remote.NODE_TYPE_COMMENT)
    expect(schema.MUTATION_TYPE_INSERT_CHILD).toBe(
      remote.MUTATION_TYPE_INSERT_CHILD,
    )
    expect(schema.MUTATION_TYPE_REMOVE_CHILD).toBe(
      remote.MUTATION_TYPE_REMOVE_CHILD,
    )
    expect(schema.MUTATION_TYPE_UPDATE_TEXT).toBe(
      remote.MUTATION_TYPE_UPDATE_TEXT,
    )
    expect(schema.MUTATION_TYPE_UPDATE_PROPERTY).toBe(
      remote.MUTATION_TYPE_UPDATE_PROPERTY,
    )
    expect(schema.UPDATE_PROPERTY_TYPE_PROPERTY).toBe(
      remote.UPDATE_PROPERTY_TYPE_PROPERTY,
    )
    expect(schema.ROOT_ID).toBe(remote.ROOT_ID)
  })
})
