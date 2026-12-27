// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether several coins are several bets.
 *
 * The answer is one number, and the table under it is where it comes from.
 * The table wears no money colour: nothing in it goes up or down.
 */
import { useMemo, useState } from 'react'
import { Layers } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Body,
  Choices,
  Foot,
  Lead,
  Plot,
  Say,
  Waiting,
  pathOf,
  useScale,
} from './kit'
import type { TogetherCoin, TogetherSource } from '@/hooks/use-together'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useRoom } from '@/hooks/use-room'
import { useTogether } from '@/hooks/use-together'
import {
  correlationMatrix,
  dailyMoves,
  independentBets,
  sameWay,
} from '@/lib/market-read/correlation'

export function CorrelationPane() {
  const { t } = useTranslation()
  const [ref, roomy] = useRoom({ width: 560 })
  const [asked, setAsked] = usePersistedState<TogetherSource>(
    'correlation.of',
    'holdings',
  )
  const { coins, source, both, listName, state } = useTogether(asked)

  // One that has too little history would move the table under the reader.
  if (state === 'loading') return <Waiting rows={7} />
  if (coins.length < 2) {
    return (
      <PaneEmpty
        body={t('marketRead.correlation.noneBody')}
        icon={Layers}
        title={t('marketRead.correlation.noneTitle')}
      />
    )
  }
  return (
    <div className="flex h-full min-h-0 flex-col" ref={ref}>
      <PaneHeaderMetric>
        {source === 'watchlist'
          ? t('marketRead.correlation.metricList', { name: listName })
          : t('marketRead.correlation.metric')}
      </PaneHeaderMetric>
      {both && (
        <Choices
          className="mb-3"
          label={t('marketRead.correlation.of')}
          onChange={setAsked}
          options={[
            {
              value: 'holdings',
              label: t('marketRead.correlation.holdings'),
            },
            { value: 'watchlist', label: listName },
          ]}
          value={source}
        />
      )}
      <Together
        coins={coins}
        // Other coins are another question: nothing left out, nothing picked.
        key={coins.map(({ id }) => id).join()}
        roomy={roomy}
      />
    </div>
  )
}

type Pair = readonly [a: number, b: number]

function Together({
  coins,
  roomy,
}: {
  coins: Array<TogetherCoin>
  roomy: boolean
}) {
  const { t, i18n } = useTranslation()
  const [out, setOut] = useState<ReadonlySet<string>>(new Set())
  const [picked, setPicked] = useState<Pair>([0, 1])

  const moves = useMemo(
    () => coins.map((one) => dailyMoves(one.closes)),
    [coins],
  )
  const matrix = useMemo(() => correlationMatrix(moves), [moves])
  const included = coins.flatMap(({ id }, i) => (out.has(id) ? [] : [i]))
  const bets = independentBets(matrix, included)

  const toggle = (id: string) =>
    setOut((was) => {
      const next = new Set(was)
      if (next.has(id)) next.delete(id)
      else if (included.length > 2) next.add(id)
      return next
    })

  const answer = (
    <>
      <Lead>
        {t('marketRead.correlation.bets', {
          // The word follows what is printed: 1.04 reads "1.0".
          count: Number(bets.toFixed(1)),
          bets: bets.toLocaleString(i18n.language, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
        })}
      </Lead>
      <Say>
        {t('marketRead.correlation.addUp', { count: included.length })}{' '}
        {t(
          bets < 1.7
            ? 'marketRead.correlation.fallTogether'
            : bets < included.length / 2
              ? 'marketRead.correlation.someApart'
              : 'marketRead.correlation.apart',
        )}
      </Say>
    </>
  )
  const table = (
    <Matrix
      coins={coins}
      matrix={matrix}
      onPick={setPicked}
      onToggle={toggle}
      out={out}
      picked={picked}
      roomy={roomy}
    />
  )
  const duo = <Duo coins={coins} moves={moves} picked={picked} />
  const foot = <Foot>{t('marketRead.correlation.foot')}</Foot>

  if (roomy) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-[264px_minmax(0,1fr)] gap-5">
        <Body>
          {answer}
          {duo}
        </Body>
        <Body>
          {table}
          {foot}
        </Body>
      </div>
    )
  }
  return (
    <Body className="flex-1">
      {answer}
      <div className="mt-3 shrink-0">{table}</div>
      {duo}
      {foot}
    </Body>
  )
}

function Matrix({
  coins,
  matrix,
  out,
  picked,
  onPick,
  onToggle,
  roomy,
}: {
  coins: Array<TogetherCoin>
  matrix: Array<Array<number | null>>
  out: ReadonlySet<string>
  picked: Pair
  onPick: (pair: Pair) => void
  onToggle: (id: string) => void
  roomy: boolean
}) {
  const { t } = useTranslation()
  const height = roomy ? 'h-[34px]' : 'h-[26px]'
  return (
    <div
      className="grid shrink-0 gap-0.5"
      style={{
        gridTemplateColumns: `26px repeat(${coins.length}, minmax(0, 1fr))`,
      }}
    >
      <span />
      {coins.map((coin) => {
        const left = out.has(coin.id)
        const says = t(
          left
            ? 'marketRead.correlation.countAgain'
            : 'marketRead.correlation.leaveOut',
          { coin: coin.name },
        )
        return (
          <button
            aria-label={says}
            aria-pressed={!left}
            className={cn(
              'flex h-7 cursor-pointer items-center justify-center rounded-[7px] transition-[background-color,opacity] hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
              left && 'opacity-25',
            )}
            key={coin.id}
            onClick={() => onToggle(coin.id)}
            title={says}
            type="button"
          >
            <Coin coin={coin} />
          </button>
        )
      })}
      {coins.map((row, i) => (
        <div className="contents" key={row.id}>
          <span
            className={cn(
              'flex items-center justify-center transition-opacity',
              height,
              out.has(row.id) && 'opacity-25',
            )}
          >
            <Coin coin={row} />
          </span>
          {coins.map((column, j) => {
            if (i === j) {
              return (
                <i
                  className={cn('rounded-[5px] bg-well', height)}
                  key={column.id}
                />
              )
            }
            const value = matrix[i][j]
            const [a, b] = picked
            const on = (i === a && j === b) || (i === b && j === a)
            // Two steps, so that "a lot" is told apart at a glance.
            const share =
              value === null || value <= 0
                ? 5
                : value < 0.7
                  ? 5 + value * 34
                  : 56 + (value - 0.7) * 72
            return (
              <button
                aria-label={
                  value === null
                    ? t('marketRead.correlation.cellUnknown', {
                        a: row.name,
                        b: column.name,
                      })
                    : t('marketRead.correlation.cell', {
                        a: row.name,
                        b: column.name,
                        value: Math.round(value * 100),
                      })
                }
                aria-pressed={on}
                className={cn(
                  'cursor-pointer rounded-[5px] font-mono text-[11.5px] leading-none font-medium tabular-nums transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
                  height,
                  (value ?? 0) >= 0.7 ? 'text-background' : 'text-foreground',
                  on && 'outline-2 -outline-offset-2 outline-field-gold',
                  (out.has(row.id) || out.has(column.id)) && 'opacity-25',
                )}
                key={column.id}
                onClick={() => onPick([i, j])}
                style={{
                  background: `color-mix(in srgb, var(--foreground) ${share.toFixed(0)}%, var(--card))`,
                }}
                type="button"
              >
                {value === null ? '' : Math.round(value * 100)}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function Coin({ coin }: { coin: TogetherCoin }) {
  return (
    <PairAvatar
      assetClass={coin.cls}
      base={coin.base}
      className="size-5 text-[7px]"
      market={coin.market}
      size="xs"
    />
  )
}

/** Two of them over the same month, each from where it started. */
function Duo({
  coins,
  moves,
  picked,
}: {
  coins: Array<TogetherCoin>
  moves: Array<Map<number, number>>
  picked: Pair
}) {
  const { t } = useTranslation()
  const [a, b] = picked
  const lines = [a, b].map((i) => {
    const { closes } = coins[i]
    return closes.map(({ close }) => close / closes[0].close)
  })
  const all = lines.flat()
  const y = useScale(Math.min(...all), Math.max(...all), 4)
  const { days, of } = sameWay(moves[a], moves[b])
  const tones = ['var(--field-gold)', 'var(--field-cyan)']
  return (
    <div className="mt-3.5 shrink-0">
      <div className="mb-2 flex gap-4 text-[12.5px] font-semibold">
        {[a, b].map((i, at) => (
          <span className="flex items-center gap-1.5" key={coins[i].id}>
            <Coin coin={coins[i]} />
            {coins[i].name}
            <i
              className="h-[3px] w-3.5 rounded-full"
              style={{ background: tones[at] }}
            />
          </span>
        ))}
      </div>
      <div className="relative h-[84px]">
        <Plot
          label={t('marketRead.correlation.plot', {
            a: coins[a].name,
            b: coins[b].name,
          })}
        >
          {lines.map((line, at) => (
            <path
              d={pathOf(
                line.map((value, i) => [
                  (i / Math.max(1, line.length - 1)) * 100,
                  y(value),
                ]),
              )}
              fill="none"
              key={tones[at]}
              stroke={tones[at]}
              strokeLinejoin="round"
              strokeWidth={2}
            />
          ))}
        </Plot>
      </div>
      <Say className="mt-2">
        <Trans
          components={{ b: <b /> }}
          i18nKey="marketRead.correlation.sameWay"
          values={{ days, of }}
        />
      </Say>
    </div>
  )
}
