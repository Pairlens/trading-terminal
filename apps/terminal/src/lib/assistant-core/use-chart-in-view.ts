// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useId } from 'react'
import { useInPicture } from '@/lib/layout/board-picture'
import { useLookingAtStore } from '@/stores/looking-at-store'

/**
 * Called by whatever draws a chart: this is what is in front of the user. The
 * answer is for a board with several, and says that this one is in use now.
 */
export function useChartInView(
  market: string,
  pair: string,
  timeframe: string,
): () => void {
  const owner = useId()
  const show = useLookingAtStore((state) => state.show)
  const hide = useLookingAtStore((state) => state.hide)
  const inPicture = useInPicture()
  useEffect(() => {
    if (pair && !inPicture) show(owner, { market, pair, timeframe })
  }, [show, owner, market, pair, timeframe, inPicture])
  useEffect(() => () => hide(owner), [hide, owner])
  const toFront = useLookingAtStore((state) => state.toFront)
  return useCallback(() => toFront(owner), [toFront, owner])
}
