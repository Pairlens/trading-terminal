// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useId } from 'react'
import { useLookingAtStore } from '@/stores/looking-at-store'

/** Called by whatever draws a chart: this is what is in front of the user. */
export function useChartInView(
  market: string,
  pair: string,
  timeframe: string,
): void {
  const owner = useId()
  const show = useLookingAtStore((state) => state.show)
  const hide = useLookingAtStore((state) => state.hide)
  useEffect(() => {
    if (pair) show(owner, { market, pair, timeframe })
  }, [show, owner, market, pair, timeframe])
  useEffect(() => () => hide(owner), [hide, owner])
}
