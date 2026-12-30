// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { createExchange } from '@pairlens/fast-exchange-connectors'
import { okx } from '@pairlens/fast-exchange-connectors/okx'

const exchange = createExchange(okx)

exchange.watchTicker({ base: 'BTC', quote: 'USDT' }, ({ bid, ask }) => {
  console.log(bid, ask)
})
