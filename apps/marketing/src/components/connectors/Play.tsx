// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The library at the top of its own page. Seventeen logos, a few lines of code
// in which only a name changes, and the order book those lines give. It begins
// on a recording. A press connects this browser to that exchange, for real.
import { LogoTile } from '@pairlens/design-system'
import { code, cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { Ladder, priceText } from './Ladder'
import { ALL, Rail } from './Rail'
import { PACKAGE, factsOf, logoOf } from './exchanges'
import { useBook } from './useBook'
import { WITH_BITCOIN, apart, useEverywhere } from './useEverywhere'
import type { ReactNode } from 'react'
import type { Quote } from './useEverywhere'
import type { Told, Watching } from './useBook'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const ROWS = 8

export default function Play() {
  const box = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(box, 0.15)
  const [playing, setPlaying] = useAutoplay()
  const [who, setWho] = useState<string | null>(null)
  const running = playing && visible
  const isAll = who === ALL
  const watching = useBook(isAll ? null : who, running && !isAll)
  const quotes = useEverywhere(running && isAll)

  const name = who && !isAll ? factsOf(who).name : 'OKX'
  const { is, told } = watching
  // Once for every press: whether an exchange lets a page in is theirs to say.
  useEffect(() => {
    if (!who || isAll || (is !== 'live' && is !== 'refused')) return
    track('connector_tried', { exchange: who, ended: told?.kind ?? is })
  }, [who, isAll, is, told?.kind])

  const press = (next: string) => {
    setWho(next)
    setPlaying(true)
    if (next === ALL) track('connector_tried', { exchange: ALL, ended: 'live' })
  }

  return (
    <div ref={box} className="conn-play" id="play">
      <p className="conn-invite">
        Press an exchange. Your browser connects to it.
      </p>
      <Rail
        label="Connect to an exchange"
        pressed={who}
        shown={who ?? 'okx'}
        hasAll
        onPress={press}
      />

      <div className="conn-stage">
        <figure className="pds-code conn-code">
          <pre tabIndex={0}>
            <code>
              {isAll ? (
                <EveryCode />
              ) : (
                <OneCode
                  of={who ?? 'okx'}
                  asks={!factsOf(who ?? 'okx').quote}
                />
              )}
            </code>
          </pre>
          <figcaption>
            {isAll
              ? 'One loop for all of them.'
              : 'Only the gold words change.'}
          </figcaption>
        </figure>

        <div className={cx('dark conn-screen', ground('panel'))}>
          <header>
            <p aria-live="polite">
              {isAll ? 'Live from everywhere' : heading(watching, name)}
            </p>
            {(is !== 'refused' || isAll) && (
              <PauseToggle
                playing={playing}
                onChange={setPlaying}
                thing="the prices"
                size="small"
              />
            )}
          </header>
          {isAll ? (
            <Everywhere quotes={quotes} />
          ) : is === 'refused' && told ? (
            <Refused told={told} name={name} />
          ) : (
            <One watching={watching} name={name} />
          )}
        </div>
      </div>
      <p className="conn-under">
        {who
          ? 'Straight from your browser to the exchange, with the package from npm. Nothing of ours is in between.'
          : 'What moves here is OKX as it was on 30 December 2026, played to the package from npm. Until you press, nothing is asked of any exchange.'}
      </p>
    </div>
  )
}

function heading({ is }: Watching, name: string) {
  if (is === 'recording') return `${name}, recorded`
  if (is === 'asking') return `Asking ${name}`
  if (is === 'refused') return `${name} said no`
  return `Live from ${name}`
}

const K = ({ children }: { children: string }) => (
  <span className={code.key}>{children}</span>
)
const S = ({ children }: { children: ReactNode }) => (
  <span className={code.string}>{children}</span>
)

/** The part of the code that is another word at another exchange. */
function Name({ children }: { children: string }) {
  return (
    <mark key={children} className="conn-name">
      <span>{children}</span>
    </mark>
  )
}

function OneCode({ of, asks }: { of: string; asks: boolean }) {
  const { quote } = factsOf(of)
  return (
    <>
      <K>import</K> {'{ createExchange }\n  '}
      <K>from</K> <S>'{PACKAGE}'</S>
      {'\n'}
      <K>import</K> {'{ '}
      <Name>{of}</Name>
      {' }\n  '}
      <K>from</K> <S>'{PACKAGE}/</S>
      <span className="conn-whole">
        <Name>{of}</Name>
        <S>'</S>
      </span>
      {'\n\n'}
      <K>const</K> exchange = createExchange(
      <Name>{of}</Name>
      {')\n'}
      {asks && (
        <>
          <K>const</K> [event] ={'\n  '}
          <K>await</K> exchange.events({'{ '}busy: <K>true</K>
          {' })\n'}
          <K>const</K> [yes] = event.markets[
          <span className={code.number}>0</span>].outcomes{'\n'}
        </>
      )}
      {'\n'}
      exchange.watchBook({'\n  '}
      {asks ? (
        '{ outcome: yes.id }'
      ) : (
        <>
          {'{ '}base: <S>'BTC'</S>, quote: <S>'{quote}'</S>
          {' }'}
        </>
      )}
      {',\n  ({ bids, asks }) => draw(bids, asks),\n)'}
    </>
  )
}

function EveryCode() {
  return (
    <>
      <K>const</K> exchanges = [{'\n  '}
      {WITH_BITCOIN.map(({ id }, index) => (
        <span key={id}>
          <Name>{id}</Name>
          {index % 3 === 2 ? ',\n  ' : ', '}
        </span>
      )).slice(0, -1)}
      <Name>{WITH_BITCOIN[WITH_BITCOIN.length - 1].id}</Name>
      {',\n]\n\n'}
      <K>for</K> (<K>const</K> file <K>of</K> exchanges) {'{\n  '}
      createExchange(file).watchTicker({'\n    '}
      {'{ '}base: <S>'BTC'</S>, quote: quotes[file.id]
      {' },\n    ({ last }) => draw(file.name, last),\n  )\n}'}
    </>
  )
}

function One({ watching, name }: { watching: Watching; name: string }) {
  const { book, is, perSecond, question } = watching
  const [bid] = book.bids
  const [ask] = book.asks
  return (
    <div className={cx('conn-one', is === 'asking' && 'conn-waits')}>
      <p className="conn-about">
        {question ? (
          <>
            {question.event} <b>{question.answer}</b>
          </>
        ) : (
          `BTC/${factsOf(book.of).quote ?? 'USDT'}`
        )}
      </p>
      <p className="conn-best">
        <span>
          <b>{bid ? priceText(bid[0]) : ''}</b> best bid
        </span>
        <span>
          <b>{ask ? priceText(ask[0]) : ''}</b> best ask
        </span>
      </p>
      <Ladder bids={book.bids} asks={book.asks} rows={ROWS} />
      <p className="conn-count">
        {is === 'asking'
          ? `Finding the market and opening a connection to ${name}`
          : perSecond > 0
            ? `${perSecond} whole ${perSecond === 1 ? 'book' : 'books'} a second, sorted and checked`
            : 'A whole book, sorted and checked, whenever it changes'}
      </p>
    </div>
  )
}

const WHY: Partial<Record<NonNullable<Told['kind']>, string>> = {
  'needs-app':
    'That is the exchange’s decision. The same code works on a server, in a script or in a desktop app.',
  region: 'It turns away the country you are in.',
  busy: 'It was asked too often from your address. Try again in a minute.',
  network:
    'It may be closed where you are, or your network does not let it through. The library goes on trying.',
}

function Refused({ told, name }: { told: Told; name: string }) {
  // A line that does not open has no kind, and says so with its address.
  const kind = told.kind ?? 'network'
  return (
    <div className="conn-refused">
      <p>{kind === 'network' ? `${name} does not answer` : told.says}</p>
      {WHY[kind] && <p>{WHY[kind]}</p>}
      {told.kind && (
        <code>
          error.kind === <S>'{told.kind}'</S>
        </code>
      )}
    </div>
  )
}

function Everywhere({ quotes }: { quotes: Record<string, Quote> }) {
  const far = apart(quotes)
  return (
    <div className="conn-everywhere">
      <ul>
        {WITH_BITCOIN.map(({ id, name, quote }) => {
          const { price = null, told = null } = quotes[id] ?? {}
          return (
            <li key={id} className={cx(!price && 'conn-waits')}>
              <LogoTile src={logoOf(id)} alt="" size={38} />
              <span>{name}</span>
              {price ? (
                <b>
                  {priceText(price)}
                  {quote === 'USDC' && <small> USDC</small>}
                </b>
              ) : (
                <em>
                  {told
                    ? told.kind === 'needs-app'
                      ? 'Not in a web page'
                      : 'No answer here'
                    : 'Asking'}
                </em>
              )}
            </li>
          )
        })}
      </ul>
      <p className="conn-count">
        {far
          ? `The same bitcoin, ${priceText(far.by)} USDT apart: ${far.cheapest} is the cheapest, ${far.dearest} the dearest`
          : 'One bitcoin, at every exchange that sells it'}
      </p>
    </div>
  )
}
