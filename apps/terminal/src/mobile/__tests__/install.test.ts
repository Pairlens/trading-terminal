// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import {
  ASK_SPACING_MS,
  SETTLE_MS,
  isHintDue,
  markHintOver,
  markHintShown,
} from '../install/hint-pacing'
import { INSTALL_STEPS, scenesOf } from '../install/install-steps'
import { installWay, isSafari, startsEmpty } from '../install/install-way'
import type { InstallWay } from '../install/install-way'
import {
  GLOBAL_SPACING_MS,
  markPromptShown,
  readPromptState,
} from '@/lib/growth/growth-prompt'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'

const way = (userAgent: string, canPrompt = false, touchPoints = 5) =>
  installWay({ userAgent, touchPoints, canPrompt })

describe('installWay', () => {
  // Safari froze the system's version in its user agent, so an iPhone on
  // iOS 27 still says 18_7 there. Only `Version/` tells the truth.
  it('knows where each Safari keeps its Share button', () => {
    const safari = (version: string) =>
      way(`${IPHONE} Version/${version} Mobile/15E148 Safari/604.1`)
    expect(safari('27.0')).toBe('safari-menu')
    expect(safari('28.1')).toBe('safari-menu')
    expect(safari('26.2')).toBe('safari-dots')
    expect(safari('18.5')).toBe('safari-share')
  })

  it('does not send Chrome or Edge on an iPhone to a Safari button', () => {
    expect(way(`${IPHONE} CriOS/150.0 Mobile/15E148 Safari/604.1`)).toBe(
      'ios-share',
    )
    expect(way(`${IPHONE} FxiOS/150.0 Mobile/15E148 Safari/605.1.15`)).toBe(
      'ios-share',
    )
    expect(
      way(`${IPHONE} Version/18.0 EdgiOS/150.0 Mobile/15E148 Safari/605.1.15`),
    ).toBe('ios-menu')
  })

  it('says so when the page is open inside another app', () => {
    expect(way(`${IPHONE} Mobile/15E148 Instagram 400.0`)).toBe('in-app')
    // An app that adds nothing of its own still does not say Safari.
    expect(way(`${IPHONE} Mobile/15E148`)).toBe('in-app')
    expect(
      way(`${ANDROID.replace('K)', 'K; wv)')} Chrome/150.0 Mobile Safari`),
    ).toBe('in-app')
  })

  it('uses the prompt on Android when the browser offers one', () => {
    const chrome = `${ANDROID} Chrome/150.0.0.0 Mobile Safari/537.36`
    expect(way(chrome, true)).toBe('android-prompt')
    expect(way(chrome)).toBe('android-menu')
  })

  it('has nothing to say to a computer', () => {
    expect(way(MAC, false, 0)).toBeNull()
    // The same words from an iPad, whose window can be this narrow.
    expect(way(MAC, false, 5)).toBe('safari-share')
  })
})

const WAYS = Object.keys(INSTALL_STEPS) as Array<InstallWay>

describe('the steps', () => {
  it('always end with the icon on the Home Screen', () => {
    for (const each of WAYS) expect(scenesOf(each).at(-1)).toBe('home')
  })

  it('show a picture of their own', () => {
    for (const each of WAYS) {
      const scenes = scenesOf(each)
      expect(new Set(scenes).size).toBe(scenes.length)
    }
  })

  it('send somebody with Share in the bar on to the step it says', () => {
    // `hints.shareInBar` names step 3 in seventeen languages.
    for (const each of ['safari-menu', 'safari-dots'] as const) {
      const at = INSTALL_STEPS[each].findIndex((s) => s.scene === 'share')
      expect(at + 1).toBe(3)
    }
  })

  it('only promise shared accounts where they are shared', () => {
    expect(WAYS.filter((w) => !startsEmpty(w))).toEqual([
      'android-menu',
      'android-prompt',
      'in-app',
    ])
    expect(WAYS.filter(isSafari)).toEqual([
      'safari-menu',
      'safari-dots',
      'safari-share',
    ])
  })
})

describe('the card that offers it', () => {
  const saved = globalThis.localStorage
  const stored = new Map<string, string>()
  const T0 = 1_800_000_000_000
  const later = T0 + SETTLE_MS

  const activeDays = (days: number) =>
    stored.set(
      'pairlens:growth-engagement',
      JSON.stringify({
        v: 1,
        days: Array.from({ length: days }, (_, i) => `2026-12-0${i + 1}`),
        pairs: [],
        trades: 0,
        edits: 0,
        builds: 0,
        copilot: 0,
      }),
    )

  beforeEach(() => {
    stored.clear()
    globalThis.localStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    } as Storage
  })
  afterEach(() => {
    globalThis.localStorage = saved
  })

  it('waits for a second day, and for a minute', () => {
    activeDays(1)
    expect(isHintDue(T0, later)).toBe(false)
    activeDays(2)
    expect(isHintDue(T0, later - 1)).toBe(false)
    expect(isHintDue(T0, later)).toBe(true)
  })

  it('comes twice at most, weeks apart', () => {
    activeDays(2)
    markHintShown(later)
    expect(isHintDue(T0, later + ASK_SPACING_MS - 1)).toBe(false)
    expect(isHintDue(T0, later + ASK_SPACING_MS)).toBe(true)
    markHintShown(later + ASK_SPACING_MS)
    expect(isHintDue(T0, later + 10 * ASK_SPACING_MS)).toBe(false)
  })

  it('never comes back once the guide was opened', () => {
    activeDays(2)
    markHintOver()
    expect(isHintDue(T0, later)).toBe(false)
  })

  it('shares its fortnight with the growth prompt, both ways', () => {
    activeDays(2)
    markPromptShown('github-star', later)
    expect(isHintDue(T0, later + GLOBAL_SPACING_MS - 1)).toBe(false)
    expect(isHintDue(T0, later + GLOBAL_SPACING_MS)).toBe(true)

    markHintShown(later + GLOBAL_SPACING_MS)
    expect(readPromptState().lastPromptAt).toBe(later + GLOBAL_SPACING_MS)
    expect(readPromptState().actions['github-star']?.asks).toBe(1)
  })
})
