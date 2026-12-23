// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the terminal looks like after each of the six requests.
import { cx } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { SUPERTREND, carry, coinOf } from './requests'
import type { ReactNode } from 'react'
import type { CandleChartProps } from '@/components/desk/CandleChart'
import type { Asset, Level } from '@/lib/market'
import type { RequestId } from './requests'
import { CandleChart } from '@/components/desk/CandleChart'
import { MovingPane, Pane } from '@/components/desk/Pane'
import { PythonCode } from '@/components/desk/PythonCode'
import {
  ASSETS,
  FED_ODDS,
  FUNDING,
  exits,
  money,
  orderBook,
  reward,
  signed,
  study,
} from '@/lib/market'
import { useMovingTiles } from '@/lib/moving-tiles'
import { track } from '@/scripts/analytics-events'

function ChartPane({ asset, drawn }: Omit<CandleChartProps, 'marks'>) {
  const { pair } = ASSETS[asset]
  // Stocks trade in the day, so their candles are not four hours apart.
  const every = asset === 'AAPL' || asset === 'TSLA' ? '' : ', 4 hours'
  return (
    <Pane
      title="Chart"
      note={`${pair}${every}, ${signed(study(asset).move)} in December`}
      className="home-plot"
    >
      <CandleChart asset={asset} drawn={drawn} />
    </Pane>
  )
}

function BookSide({
  levels,
  asset,
  most,
  side,
}: {
  levels: ReadonlyArray<Level>
  asset: Asset
  most: number
  side: 'ask' | 'bid'
}) {
  return levels.map(([price, size]) => (
    <div key={price} className={cx('home-level', `home-level-${side}`)}>
      <span
        aria-hidden="true"
        className="home-level-depth"
        style={{ width: `${(size / most) * 100}%` }}
      />
      <span>{money(asset, price)}</span>
      <span>{size.toLocaleString('en-US')}</span>
    </div>
  ))
}

function OrderBook({ asset }: { asset: Asset }) {
  const { asks, bids } = orderBook(asset)
  const most = Math.max(...asks.concat(bids).map(([, size]) => size))
  const { close, move } = study(asset)
  return (
    <Pane title="Order book" note={ASSETS[asset].pair} className="home-book">
      <div className="home-levels">
        <BookSide levels={asks} asset={asset} most={most} side="ask" />
        <div className={cx('home-last', move < 0 && 'home-fell')}>
          {money(asset, close)}
        </div>
        <BookSide levels={bids} asset={asset} most={most} side="bid" />
      </div>
    </Pane>
  )
}

function OrderTicket({ asset }: { asset: Asset }) {
  const [confirmed, setConfirmed] = useState(false)
  const { close, stop, target } = study(asset)
  return (
    <Pane title="Order">
      <div className="home-ticket">
        <p className="home-ticket-title">
          Buy {ASSETS[asset].name} with both exits set
        </p>
        <dl className="home-ticket-lines">
          <dt>Buy at</dt>
          <dd>{money(asset, close)}</dd>
          <dt>Stop loss</dt>
          <dd className="home-fell">{money(asset, stop)}</dd>
          <dt>Take profit</dt>
          <dd className="home-rose">{money(asset, target)}</dd>
          <dt>Risk to reward</dt>
          <dd>1 to {reward(asset)}</dd>
        </dl>
        <button
          type="button"
          className="home-confirm"
          onClick={() => setConfirmed(true)}
        >
          Confirm order
        </button>
        <p className="home-small" aria-live="polite">
          {confirmed
            ? 'This is a demo, so nothing was sent.'
            : 'Nothing is sent until you confirm.'}
        </p>
      </div>
    </Pane>
  )
}

function ExitSteps({ asset }: { asset: Asset }) {
  return (
    <Pane
      title="Workflow"
      note={`Runs after you buy at ${money(asset, study(asset).close)}`}
    >
      <ol className="home-exits">
        {exits(asset).map((exit) => (
          <li
            key={exit.price}
            className={exit.kind === 'stop' ? 'home-exit-stop' : undefined}
          >
            <strong>
              {exit.name} <span>{exit.move}</span>
            </strong>
            <span className="home-exit-price">{money(asset, exit.price)}</span>
            <span className="home-small">{exit.sells}</span>
          </li>
        ))}
      </ol>
    </Pane>
  )
}

const FUNDED = ['BTC', 'ETH', 'SOL'] as const
const rate = (value: number) =>
  `${value < 0 ? '\u2212' : ''}${Math.abs(value).toFixed(4)}`

function FundingMatrix({ asset }: { asset: Asset }) {
  const coin = coinOf(asset)
  return (
    <Pane title="Funding matrix" note="Percent every 8 hours">
      <div className="home-funding-holder">
        <table className="home-funding">
          <thead>
            <tr>
              <td />
              {FUNDED.map((name) => (
                <th key={name} scope="col">
                  {ASSETS[name].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FUNDING.map(({ venue, logo, rates }) => (
              <tr key={venue}>
                <th scope="row">
                  <img src={logo} alt="" width={32} height={32} />
                  {venue}
                </th>
                {FUNDED.map((name) => (
                  <td
                    key={name}
                    className={cx(
                      name === coin && 'home-rate',
                      name === coin && rates[name] < 0 && 'home-rate-negative',
                    )}
                  >
                    {rate(rates[name])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Pane>
  )
}

function Carry({ asset }: { asset: Asset }) {
  const coin = coinOf(asset)
  const { best, worst } = carry(coin)
  return (
    <Pane title="Carry">
      <div className="home-statement">
        <p className="home-statement-title">
          Shorting {ASSETS[coin].name} pays most on {best.venue}
        </p>
        <div>
          <p className="home-carry">+{rate(best.rate)}%</p>
          <p className="desk-quiet">
            {worst.rate < 0
              ? `Every 8 hours. On ${worst.venue} it is the other way round, and longs collect ${rate(Math.abs(worst.rate))}%.`
              : `Every 8 hours, against ${rate(worst.rate)}% on ${worst.venue}.`}
          </p>
        </div>
      </div>
    </Pane>
  )
}

function Outcome() {
  return (
    <Pane title="Outcome" note="Polymarket">
      <div className="home-statement">
        <p className="home-statement-title">
          The Fed raises rates by 25 bps in January
        </p>
        <div>
          <p className="home-cents">{FED_ODDS[0].cents}¢</p>
          <p className="desk-quiet">
            The price is the odds. One contract pays $1.00 if it happens and
            nothing if it does not.
          </p>
        </div>
      </div>
    </Pane>
  )
}

function AllOutcomes() {
  return (
    <Pane title="All outcomes">
      <ul className="home-outcomes">
        {FED_ODDS.map(({ name, cents }) => (
          <li key={name}>
            <span>{name}</span>
            <span className="home-mono">{cents}¢</span>
            <span className="home-outcome-bar" aria-hidden="true">
              <span style={{ width: `${Math.max(1.2, cents)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </Pane>
  )
}

const WATCHED: ReadonlyArray<Asset> = ['TSLA', 'AAPL', 'BTC', 'ETH', 'SOL']

function Watchlist() {
  return (
    <Pane title="Watchlist" className="home-watchlist">
      <ul className="home-watched">
        {WATCHED.map((asset) => {
          const { close, move } = study(asset)
          return (
            <li key={asset}>
              <img src={ASSETS[asset].logo} alt="" width={30} height={30} />
              <span className="home-watched-name">{ASSETS[asset].name}</span>
              <span className="home-mono">{money(asset, close)}</span>
              <span className="home-small">December</span>
              <span
                className={cx(
                  'home-mono',
                  move < 0 ? 'home-fell' : 'home-rose',
                )}
              >
                {signed(move)}
              </span>
            </li>
          )
        })}
      </ul>
    </Pane>
  )
}

function Session() {
  return (
    <Pane title="Session" note="New York, 22 December">
      <div className="home-session">
        <p>Open, closes at 16:00</p>
        <div className="home-session-bar" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="home-session-names">
          <span>Pre-market</span>
          <span>Open</span>
          <span>After hours</span>
        </div>
      </div>
    </Pane>
  )
}

/** The panes of each desk, with the names their handles go by. */
const DESKS: Record<
  RequestId,
  (asset: Asset) => ReadonlyArray<[name: string, pane: ReactNode]>
> = {
  plan: (asset) => [
    ['the order book', <OrderBook asset={asset} />],
    ['the chart', <ChartPane asset={asset} drawn="plan" />],
    ['the order', <OrderTicket asset={asset} />],
  ],
  python: (asset) => [
    [
      'the script',
      <Pane title="main.py" note="Python">
        <PythonCode source={SUPERTREND} />
      </Pane>,
    ],
    ['the chart', <ChartPane asset={asset} drawn="trend" />],
  ],
  exits: (asset) => [
    ['the chart', <ChartPane asset={asset} drawn="exits" />],
    ['the workflow', <ExitSteps asset={asset} />],
  ],
  funding: (asset) => [
    ['the funding matrix', <FundingMatrix asset={asset} />],
    ['the carry', <Carry asset={asset} />],
  ],
  odds: () => [
    ['the outcome', <Outcome />],
    ['all outcomes', <AllOutcomes />],
  ],
  board: () => [
    ['the Tesla chart', <ChartPane asset="TSLA" />],
    ['the Apple chart', <ChartPane asset="AAPL" />],
    ['the watchlist', <Watchlist />],
    ['the session', <Session />],
  ],
}

/** The panes stay in this order on the page and only their places change, so
 * the lines of a chart are not drawn again when it is put down. */
export function Desk({
  id,
  asset,
  onLift,
}: {
  id: RequestId
  asset: Asset
  /** A pane was picked up, so the desk has to stay. */
  onLift: () => void
}) {
  const panes = DESKS[id](asset)
  const { board, tile, gap, status } = useMovingTiles({
    names: panes.map(([name]) => name),
    onLift,
    onMove: (how) => track('tiles_swapped', { how, board: 'desk' }),
  })
  return (
    <>
      <div className="home-desk moving" data-desk={id} {...board}>
        {panes.map(([name, pane], at) => (
          <MovingPane key={name} value={tile(at)}>
            {pane}
          </MovingPane>
        ))}
        <div className="moving-gap" style={gap} />
      </div>
      <p className="pds-hidden" role="status">
        {status}
      </p>
    </>
  )
}
