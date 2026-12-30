// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { createExchange } from '@pairlens/fast-exchange-connectors'
import { kalshi } from '@pairlens/fast-exchange-connectors/kalshi'

const exchange = createExchange(kalshi)

const [event] = await exchange.events({ text: 'fed rate' })
const [market] = event.markets
const [yes, no] = market.outcomes

console.log(market.question)
console.log(yes.label, yes.price)
console.log(no.label, no.price)
