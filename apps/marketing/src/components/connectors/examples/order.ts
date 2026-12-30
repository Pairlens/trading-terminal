// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { createExchange } from '@pairlens/fast-exchange-connectors'
import { okx } from '@pairlens/fast-exchange-connectors/okx'

const { API_KEY, SECRET, PASSPHRASE } = process.env

// paper: true is OKX's own demo account. No real money.
const account = createExchange(okx, { paper: true }).connect({
  key: { apiKey: API_KEY!, secret: SECRET!, passphrase: PASSPHRASE! },
})

const answer = await account.placeOrder({
  clientOrderId: 'order1',
  mode: 'paper',
  market: { base: 'BTC', quote: 'USDT' },
  side: 'buy',
  type: 'limit',
  size: { coins: '0.01' },
  price: '48000',
  exits: { stop: '46000', target: '52000' },
})
console.log(answer)
