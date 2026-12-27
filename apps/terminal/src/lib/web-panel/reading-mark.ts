// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The post somebody is reading, for the chart to show when it was written.
 *
 * A page and a chart are two panels that know nothing of each other. This is
 * the one thing they share, and it is a moment and a name: no words of the
 * page ever reach the chart.
 */
import { create } from 'zustand'

export type ReadingMark = {
  /** The panel it comes from, so only that one takes it back. */
  from: string
  /** What the page is about, as `Subject.key`. */
  about: string
  /** When it was written, in milliseconds. */
  at: number
  /** Where, for the site's mark in the flag. */
  url: string
}

export const useReadingMark = create<{ mark: ReadingMark | null }>(() => ({
  mark: null,
}))

export function showMark(mark: ReadingMark) {
  const now = useReadingMark.getState().mark
  if (
    now?.from === mark.from &&
    now.about === mark.about &&
    now.at === mark.at &&
    now.url === mark.url
  )
    return
  useReadingMark.setState({ mark })
}

export function takeMark(from: string) {
  if (useReadingMark.getState().mark?.from === from) {
    useReadingMark.setState({ mark: null })
  }
}
