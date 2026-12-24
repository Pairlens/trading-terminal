// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether a panel has room for its bigger version.
 *
 * Container queries answer most of this in CSS, and a panel should use those
 * first. This is for the two cases they cannot serve: a panel that changes
 * with its HEIGHT (the board's containers only measure width), and one whose
 * two versions are different trees, where hiding one of them with CSS would
 * still mount its charts and its timers.
 *
 * It re-renders only when an answer flips, never on every pixel of a drag.
 */
import { useCallback, useRef, useState } from 'react'

export function useRoom(needs: {
  width?: number
  height?: number
}): [ref: (el: HTMLElement | null) => void, roomy: boolean] {
  const { width = 0, height = 0 } = needs
  const [roomy, setRoomy] = useState(true)
  const observer = useRef<ResizeObserver | null>(null)

  const ref = useCallback(
    (el: HTMLElement | null) => {
      observer.current?.disconnect()
      observer.current = null
      if (!el) return
      const measure = () =>
        setRoomy(el.clientWidth >= width && el.clientHeight >= height)
      measure()
      observer.current = new ResizeObserver(measure)
      observer.current.observe(el)
    },
    [width, height],
  )

  return [ref, roomy]
}

/**
 * How many rows of one height a list has room for.
 *
 * For a list that has to choose what to leave out, rather than let the bottom
 * edge choose for it.
 */
export function useFittingRows(
  rowHeight: number,
): [ref: (el: HTMLElement | null) => void, rows: number] {
  const [rows, setRows] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)

  const ref = useCallback(
    (el: HTMLElement | null) => {
      observer.current?.disconnect()
      observer.current = null
      if (!el) return
      const measure = () => setRows(Math.floor(el.clientHeight / rowHeight))
      measure()
      observer.current = new ResizeObserver(measure)
      observer.current.observe(el)
    },
    [rowHeight],
  )

  return [ref, rows]
}

/**
 * How many columns of a `repeat(auto-fill, minmax(…, 1fr))` grid fit.
 *
 * For a shelf that shows two full rows and keeps the rest behind a button: the
 * browser knows how many tiles make a row, and does not tell.
 */
export function useFittingColumns(
  columnWidth: number,
  gap: number,
): [ref: (el: HTMLElement | null) => void, columns: number] {
  const [columns, setColumns] = useState(1)
  const observer = useRef<ResizeObserver | null>(null)

  const ref = useCallback(
    (el: HTMLElement | null) => {
      observer.current?.disconnect()
      observer.current = null
      if (!el) return
      const measure = () =>
        setColumns(
          Math.max(1, Math.floor((el.clientWidth + gap) / (columnWidth + gap))),
        )
      measure()
      observer.current = new ResizeObserver(measure)
      observer.current.observe(el)
    },
    [columnWidth, gap],
  )

  return [ref, columns]
}
