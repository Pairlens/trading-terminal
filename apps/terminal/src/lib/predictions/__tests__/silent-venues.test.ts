// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import { SilentVenues } from '../silent-venues'

const venue = (market: string, silent = false) => ({
  market,
  label: market === 'kalshi' ? 'Kalshi' : 'Polymarket',
  silent,
})

describe('SilentVenues', () => {
  let said: Array<string> = []
  let venues: SilentVenues
  beforeEach(() => {
    said = []
    venues = new SilentVenues(
      (names) => said.push(names.join('+')),
      () => said.push('taken back'),
    )
  })

  test('says nothing while everybody answers', () => {
    venues.hear([venue('kalshi'), venue('polymarket')])
    expect(said).toEqual([])
  })

  test('says it once, however many panels hear it and however long it lasts', () => {
    const answer = [venue('kalshi'), venue('polymarket', true)]
    for (let i = 0; i < 20; i++) venues.hear(answer)
    expect(said).toEqual(['Polymarket'])
  })

  test('names both when the second one goes quiet too', () => {
    venues.hear([venue('kalshi'), venue('polymarket', true)])
    venues.hear([venue('kalshi', true), venue('polymarket', true)])
    expect(said).toEqual(['Polymarket', 'Kalshi+Polymarket'])
  })

  test('takes it back when they answer, and the next silence is news again', () => {
    venues.hear([venue('polymarket', true)])
    venues.hear([venue('polymarket')])
    venues.hear([venue('polymarket')])
    venues.hear([venue('polymarket', true)])
    expect(said).toEqual(['Polymarket', 'taken back', 'Polymarket'])
  })

  test('one of two coming back is no new message', () => {
    venues.hear([venue('kalshi', true), venue('polymarket', true)])
    venues.hear([venue('kalshi'), venue('polymarket', true)])
    expect(said).toEqual(['Kalshi+Polymarket'])
  })
})
