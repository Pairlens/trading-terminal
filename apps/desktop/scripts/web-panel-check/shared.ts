// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** Where the check listens, for the terminal and for its own websites. */
export const PORT = 47821
export const HOST = `http://127.0.0.1:${PORT}`

/** What a website of the check says about itself, twice a second. */
export type Beat = {
  page: string
  /** When it was heard, by the check's own clock. */
  at: number
  width: number
  dark: boolean
  /** Another one each time the page is loaded. */
  load: string
  /** What stood after the question mark of its address. */
  asked: string
  /** Whether it already had its cookie when it was loaded. */
  knownBefore: boolean
  /** What came of asking the app for a saved key. */
  key: string
  playing: boolean
  time: number
  /** Its video plays with the sound on. */
  heard: boolean
  /** The middle of what there is to press on it, by its own measure. */
  target: { x: number; y: number } | null
}

/** One line of the report. */
export type Line = { check: string; ok: boolean; detail: string }
