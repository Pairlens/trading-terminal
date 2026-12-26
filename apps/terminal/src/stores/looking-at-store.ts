// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart in front of the user, in the three words that name it.
 *
 * The assistant's window sits above the router outlet and says what it is
 * looking at. The chart's own handle (`chart-service.ts`) is a stable object
 * of getters, on purpose, so nothing re-renders when a timeframe changes: this
 * store is the one line that does have to.
 */
import { create } from 'zustand'

export type ChartInView = { market: string; pair: string; timeframe: string }

type LookingAtStore = {
  /** Newest last, so closing one of two charts falls back to the other. */
  charts: Array<{ owner: string; chart: ChartInView }>
  show: (owner: string, chart: ChartInView) => void
  hide: (owner: string) => void
}

export const useLookingAtStore = create<LookingAtStore>((set) => ({
  charts: [],
  show: (owner, chart) =>
    set((state) => {
      const at = state.charts.findIndex((entry) => entry.owner === owner)
      if (at < 0) return { charts: [...state.charts, { owner, chart }] }
      return {
        charts: state.charts.map((entry, i) =>
          i === at ? { owner, chart } : entry,
        ),
      }
    }),
  hide: (owner) =>
    set((state) => ({
      charts: state.charts.filter((entry) => entry.owner !== owner),
    })),
}))
