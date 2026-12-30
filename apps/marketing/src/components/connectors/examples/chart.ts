// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { createExchange } from '@pairlens/fast-exchange-connectors'
import { okx } from '@pairlens/fast-exchange-connectors/okx'
import { createChart } from '@pairlens/fast-financial-charts'
import type { Candle } from '@pairlens/fast-exchange-connectors'

const id = 'BTC-USDT'
const chart = createChart(document.getElementById('chart')!, {
  series: [{ id, bars: [] }],
  timeframe: '1h',
})

const market = { base: 'BTC', quote: 'USDT' }
const bars = new Map<number, Candle>()

createExchange(okx).watchCandles(market, '1h', ({ candles }) => {
  // The history first, then each candle that changed.
  for (const candle of candles) bars.set(candle.ts, candle)
  chart.setSeries({ series: [{ id, bars: [...bars.values()] }] })
})
