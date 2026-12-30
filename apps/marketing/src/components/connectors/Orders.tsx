// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One order as you write it and what the exchange gets for it, word for word.
// Each of your words has a colour and travels into the message, so whatever has
// no colour is what the exchange asks for, with the reason next to it.
import { Switch } from '@pairlens/design-system'
import { code, cx, ground } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { Fragment, useEffect, useRef, useState } from 'react'
import { Rail } from './Rail'
import { factsOf } from './exchanges'
import written from './facts.json'
import type { ReactNode } from 'react'
import type { ConnectorFacts, Leaves, Line, MarkLine, Of } from './facts'
import { useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const { orders } = written as unknown as ConnectorFacts
/** Whether the package these facts are made from can carry a code of yours. */
const hasBroker = Object.values(orders).some(({ broker }) => broker)

/** Your words that an exchange has no place for. */
const UNSENT: Partial<Record<string, Partial<Record<Of, string>>>> = {
  polymarket: { id: 'stays with you, it takes none' },
  kalshi: { type: 'it has no other kind' },
}

/** Where whoever trades pays for a code, and not the exchange out of its fee. */
const ON_TOP: Partial<Record<string, string>> = {
  hyperliquid: 'Your fee comes on top of its own. Whoever trades pays it.',
  polymarket: 'A fee you set there comes on top. Whoever trades pays it.',
}

/** What a code of yours means for an order at this exchange. */
function aboutCode(who: string, name: string, order: Leaves): string {
  if (!order.broker)
    return `${name} has no such code, so the library takes none.`
  return (
    ON_TOP[who] ??
    `As ${name} describes it, you get a share of the fee people pay anyway.`
  )
}

/** A token is 77 digits long and a signature more. Both ends say enough. */
const short = (value: string) =>
  value.length > 26 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value

export default function Orders() {
  const box = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(box, 0.45)
  const [who, setWho] = useState('okx')
  const [ownCode, setOwnCode] = useState(false)
  const order = orders[who]
  const { name } = factsOf(who)

  // Your words travel into the message, for the first time and at each press.
  useEffect(() => {
    if (visible && box.current) return travel(box.current, '[data-of]')
  }, [visible, who])
  // And your code by itself, at the moment you set one.
  useEffect(() => {
    if (ownCode && box.current) return travel(box.current, '[data-of=broker]')
  }, [ownCode])

  const yours = order.lines.filter(({ of }) => of)
  const broker = ownCode ? order.broker : undefined
  const marks = broker?.lines ?? []
  const joined = marks.find(({ joins }) => joins)
  const added = marks.filter((mark) => mark.in === 'message' && !mark.joins)
  // Polymarket has a place for a code in every order, empty without one.
  const asked = order.lines.filter(
    ({ of, name: its }) => !of && !added.some((mark) => mark.name === its),
  )
  const inHeaders = marks.filter((mark) => mark.in === 'headers')
  const codeNote = ownCode
    ? aboutCode(who, name, order)
    : 'Off, unless you set one of your own.'

  return (
    <div ref={box} className="conn-orders">
      <Rail
        label="Whose message"
        pressed={who}
        isSmall
        onPress={(next) => {
          setWho(next)
          track('connector_order_viewed', { exchange: next, broker: ownCode })
        }}
      />
      <div className={cx('dark conn-sent', ground('panel'))}>
        <figure>
          <h3>You write</h3>
          <pre tabIndex={0}>
            <code>
              <OrderCode who={who} order={order} write={broker?.write} />
            </code>
          </pre>
          <figcaption>What has a colour is yours.</figcaption>
        </figure>
        <div className="conn-gets">
          <h3>{name} gets</h3>
          <ul key={who}>
            {yours.map((line) => (
              <LineOf key={line.name} line={line}>
                {broker && joined?.joins === line.of && (
                  <Marked value={joined?.value ?? ''} write={broker.write} />
                )}
              </LineOf>
            ))}
            {broker && <Marks lines={added} write={broker.write} />}
          </ul>
          {asked.length > 0 && (
            <>
              <p>{name} also asks for:</p>
              <ul key={`${who} asks`} className="conn-asked">
                {asked.map((line) => (
                  <LineOf key={line.name} line={line} />
                ))}
              </ul>
            </>
          )}
          {broker && inHeaders.length > 0 && (
            <>
              <p>And above the message:</p>
              <ul key={`${who} above`}>
                <Marks lines={inHeaders} write={broker.write} />
              </ul>
            </>
          )}
          <footer>
            <code>{order.to}</code>
            <span>
              {order.headers.length > 1
                ? 'Your key signs it in the headers. The key itself stays with you.'
                : 'Your key signs it. The key itself stays with you.'}
            </span>
          </footer>
        </div>
      </div>
      {hasBroker && (
        <>
          <Switch
            label="Broker code"
            note={codeNote}
            checked={ownCode}
            onChange={({ currentTarget: { checked } }) => {
              setOwnCode(checked)
              track('connector_order_viewed', {
                exchange: who,
                broker: checked,
              })
            }}
          />
          <p className="conn-broker">{codeNote}</p>
        </>
      )}
    </div>
  )
}

function LineOf({
  line: { name, value, of, also, why },
  children,
}: {
  line: Line
  /** What stands in front of the value. */
  children?: ReactNode
}) {
  const [first, second] = also ? value.split('-') : [short(value)]
  return (
    <li>
      <code>{name}</code>
      <span title={value}>
        {children}
        <Word of={of}>{first}</Word>
        {also && '-'}
        {also && <Word of={also}>{second}</Word>}
      </span>
      {why && <small>{why}</small>}
    </li>
  )
}

function Marks({
  lines,
  write,
}: {
  lines: Array<MarkLine>
  write: Record<string, string>
}) {
  return lines.map(({ name, value, why }) => (
    <li key={name}>
      <code>{name}</code>
      <span title={value}>
        <Marked value={value} write={write} />
      </span>
      {why && <small>{why}</small>}
    </li>
  ))
}

/** A value with the part of it that you wrote in your colour. */
function Marked({
  value,
  write,
}: {
  value: string
  write: Record<string, string>
}) {
  const yours = Object.values(write).find((word) => value.includes(word))
  if (!yours) return <b>{value}</b>
  const [before, after] = value.split(yours)
  return (
    <>
      {before && <b>{before}</b>}
      <Word of="broker">{short(yours)}</Word>
      {after && <b>{after}</b>}
    </>
  )
}

function Word({ of, children }: { of?: Of | 'broker'; children: ReactNode }) {
  return <b data-of={of}>{children}</b>
}

const K = ({ children }: { children: string }) => (
  <span className={code.key}>{children}</span>
)

function OrderCode({
  who,
  order,
  write,
}: {
  who: string
  order: Leaves
  /** The code of whoever brings the order, where they set one. */
  write: Record<string, string> | undefined
}) {
  const { market, price, size } = order
  const unsent = (of: Of) => {
    const why = UNSENT[who]?.[of]
    return why && <span className={code.quiet}>{` // ${why}`}</span>
  }
  const pair = Object.entries(market)
    .map(([key, value]) => `${key}: '${short(value)}'`)
    .join(', ')
  return (
    <>
      <K>const</K> exchange = createExchange({who}
      {write && (
        <>
          {', {\n  broker: {'}
          {Object.entries(write).map(([name, value], index, all) => (
            <Fragment key={name}>
              {all.length > 1 ? '\n    ' : ' '}
              {name}: <Word of="broker">'{short(value)}'</Word>
              {all.length > 1 && ','}
              {all.length > 1 && index === all.length - 1 && '\n  '}
            </Fragment>
          ))}
          {Object.keys(write).length > 1 ? '},\n}' : ' },\n}'}
        </>
      )}
      {')\n'}
      <K>const</K> account = exchange.connect({'{ key }'}){'\n\n'}
      <K>await</K> account.placeOrder({'{\n  '}
      clientOrderId: <Word of="id">'order1'</Word>,{unsent('id')}
      {"\n  mode: 'live',\n  market: { "}
      <Word of="market">{pair}</Word>
      {' },\n  side: '}
      <Word of="side">'buy'</Word>
      {',\n  type: '}
      <Word of="type">'limit'</Word>,{unsent('type')}
      {'\n  price: '}
      <Word of="price">'{price}'</Word>
      {',\n  size: { coins: '}
      <Word of="size">'{size}'</Word>
      {' },\n})'}
    </>
  )
}

/** Each word on the right starts where it stands on the left. */
function travel(box: HTMLElement, words: string): (() => void) | undefined {
  if (reducedMotion()) return
  // A code can be several words, so those are told apart by what they say.
  const nameOf = ({ dataset, textContent }: HTMLElement) =>
    dataset.of === 'broker' ? textContent.replaceAll("'", '') : dataset.of
  const from = new Map(
    [...box.querySelectorAll<HTMLElement>(`pre ${words}`)].map((word) => [
      nameOf(word),
      word.getBoundingClientRect(),
    ]),
  )
  const moves = [
    ...box.querySelectorAll<HTMLElement>(`.conn-gets ${words}`),
  ].flatMap((word, index) => {
    const start = from.get(nameOf(word))
    if (!start) return []
    const end = word.getBoundingClientRect()
    return word.animate(
      [
        {
          transform: `translate(${start.left - end.left}px, ${start.top - end.top}px)`,
        },
        { transform: 'none' },
      ],
      {
        duration: 620,
        delay: 60 * index,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        fill: 'backwards',
      },
    )
  })
  return () => moves.forEach((move) => move.cancel())
}
