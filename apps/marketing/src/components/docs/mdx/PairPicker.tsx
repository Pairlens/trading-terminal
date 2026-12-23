// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup } from '@pairlens/design-system'
import { cx, ground } from '@pairlens/design-system/classes'
import { useState } from 'react'

const PAIRS = [
  {
    value: 'BTC-USDT',
    buy: 'Bitcoin',
    pay: 'Tether, a dollar stablecoin,',
  },
  { value: 'ETH-USD', buy: 'Ethereum', pay: 'The US dollar' },
  { value: 'SOL-USDC', buy: 'Solana', pay: 'USDC, a dollar stablecoin,' },
]

export default function PairPicker() {
  const [chosen, setChosen] = useState(PAIRS[0].value)
  const pair = PAIRS.find(({ value }) => value === chosen)!
  const [base, quote] = chosen.split('-')
  return (
    <div className="docs-pair">
      <ChipGroup
        filled
        label="A pair to take apart"
        options={PAIRS.map(({ value }) => ({ value, label: value }))}
        value={chosen}
        onValueChange={setChosen}
      />
      <div aria-live="polite">
        <p className={cx(ground('green'))}>
          <strong>{base}</strong> {pair.buy} is what you get
        </p>
        <p className={cx(ground('orange'))}>
          <strong>{quote}</strong> {pair.pay} is what you spend
        </p>
      </div>
    </div>
  )
}
