// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Suspense, lazy } from 'react'

// Only a browser without WebGL2 asks for it, and it brings its own prices.
const CandleChart = lazy(() =>
  import('@/components/desk/CandleChart').then((module) => ({
    default: module.CandleChart,
  })),
)

export function StillChart() {
  return (
    <div className="charts-still">
      <Suspense>
        <CandleChart asset="BTC" />
      </Suspense>
      <p>
        WebGL2 is off in this browser, so this is a drawing of real Bitcoin
        candles.
      </p>
    </div>
  )
}
