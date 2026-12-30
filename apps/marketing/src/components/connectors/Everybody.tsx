// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// All seventeen, and what each of them can do.
import { ChipGroup, LogoTile } from '@pairlens/design-system'
import { useState } from 'react'
import { EXCHANGES, logoOf } from './exchanges'
import type { ExchangeFacts, Paper, Trades, Web } from './exchanges'

const TRADES: Record<Trades, string> = {
  coins: 'coins',
  perpetuals: 'perpetuals',
  questions: 'questions',
}
const WEB: Record<Web, string> = {
  all: 'Prices and accounts',
  prices: 'Prices',
  streams: 'Live prices only',
  nothing: 'Nothing',
}
const PAPER: Record<Paper, string> = {
  site: 'A practice site',
  looks: 'Checks it, places nothing',
  none: 'Not possible',
}

type Fits = (one: ExchangeFacts) => boolean
const ASKS = [
  { value: 'all', label: 'All 17', fits: () => true },
  {
    value: 'perpetuals',
    label: 'Perpetuals',
    fits: ({ trades }) => trades.includes('perpetuals'),
  },
  {
    value: 'questions',
    label: 'Prediction markets',
    fits: ({ trades }) => trades.includes('questions'),
  },
  {
    value: 'accounts',
    label: 'Accounts in a web page',
    fits: ({ web }) => web === 'all',
  },
  {
    value: 'practice',
    label: 'A place to practise',
    fits: ({ paper }) => paper === 'site',
  },
] as const satisfies ReadonlyArray<{
  value: string
  label: string
  fits: Fits
}>

export default function Everybody() {
  const [ask, setAsk] = useState<(typeof ASKS)[number]['value']>('all')
  const shown = EXCHANGES.filter(ASKS.find(({ value }) => value === ask)!.fits)
  return (
    <>
      <ChipGroup
        filled
        className="conn-asks"
        label="Show"
        options={ASKS}
        value={ask}
        onValueChange={setAsk}
      />
      <table className="conn-table">
        <thead>
          <tr>
            <th scope="col">Exchange, and what to import</th>
            <th scope="col">Trades</th>
            <th scope="col">In a web page</th>
            <th scope="col">Orders on paper</th>
            <th scope="col">Good to know</th>
          </tr>
        </thead>
        <tbody key={ask}>
          {shown.map((one) => (
            <tr key={one.id}>
              <th scope="row">
                <LogoTile src={logoOf(one.id)} alt="" size={52} />
                <span>
                  <b>{one.name}</b>
                  <code>{one.id}</code>
                  {one.futures && <code>{one.futures}</code>}
                </span>
              </th>
              <td data-label="Trades">
                <span className="conn-trades">
                  {one.trades.map((each) => TRADES[each]).join(', ')}
                </span>
              </td>
              <td data-label="In a web page">{WEB[one.web]}</td>
              <td data-label="Orders on paper">{PAPER[one.paper]}</td>
              <td>{one.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
