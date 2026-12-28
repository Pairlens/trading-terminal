// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef } from 'react'

/**
 * How many there were the last time, so that what comes in one go comes one
 * after the other: the first new one at once, the next a little later.
 */
export function useLateness(count: number): (at: number) => number {
  const there = useRef(0)
  useEffect(() => {
    there.current = count
  }, [count])
  return (at) => Math.max(0, at - there.current)
}
