// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the terminal's code says about each plugin, for the page of its own.
// Both files are written by scripts/plugin-facts.ts, never by hand.
import facts from './facts.json'
import pairs from './pairs.json'

export interface Panel {
  name: string
  text: string
}

/** A ready-made board, as the terminal lays it out. Sizes are percentages. */
export interface Board {
  name: string
  columns: ReadonlyArray<{
    width: number
    cells: ReadonlyArray<{ height: number; panes: ReadonlyArray<string> }>
  }>
}

export interface Facts {
  /** Its name in the terminal: "Kraken Market Connector". */
  name: string
  version: string
  /** Its file or folder in the repository. */
  code: string
  /** The capabilities it declares. */
  can: ReadonlyArray<string>
  timeframes?: ReadonlyArray<string>
  /** Stop-loss and take-profit orders at the venue. */
  stops?: boolean
  leverage?: number
  key?: {
    fields: ReadonlyArray<string>
    /** The venue has a practice mode that Pairlens can use. */
    paper: boolean
    /** It uses the key of another venue. */
    of?: string
  }
  /** Countries it does not open in, and where it only shows prices. */
  refused?: ReadonlyArray<string>
  look?: ReadonlyArray<string>
  /** The AI model it starts with. */
  model?: string
  panels?: ReadonlyArray<Panel>
  boards?: ReadonlyArray<Board>
}

export interface Pairs {
  /** The day they were counted. */
  day: string
  venues: Record<
    string,
    {
      pairs: number
      coins: number
      quotes: Record<string, number>
      /** One exchange per country under the same name. */
      sites?: Record<string, number>
    }
  >
}

export const FACTS = facts as Record<string, Facts>
export const PAIRS = pairs as Pairs
