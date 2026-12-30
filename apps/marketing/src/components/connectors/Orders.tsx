// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One order as you write it and what the exchange gets for it, word for word.
// Each of your words has a colour and travels into the message, so whatever has
// no colour is what the exchange asks for, with the reason next to it.
import { Switch } from '@pairlens/design-system'
import { code, cx, ground } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { Rail } from './Rail'
import { factsOf } from './exchanges'
import written from './facts.json'
import type { ReactNode } from 'react'
import type { ConnectorFacts, Leaves, Line, Of } from './facts'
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
    if (visible && box.current) return travel(box.current)
  }, [visible, who])

  const yours = order.lines.filter(({ of }) => of)
  const asked = order.lines.filter(({ of }) => !of)
  const broker = ownCode ? order.broker : undefined
  const brokerNote = ownCode
    ? (broker?.note ?? `${name} has no such code. The order stays as it is.`)
    : 'Off, unless you set one of your own'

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
              <OrderCode who={who} order={order} ownCode={ownCode} />
            </code>
          </pre>
          <figcaption>What has a colour is yours.</figcaption>
        </figure>
        <div className="conn-gets">
          <h3>{name} gets</h3>
          <ul key={who}>
            {yours.map((line) => (
              <LineOf key={line.name} line={line} />
            ))}
            {broker?.in === 'message' && (
              <LineOf line={{ ...broker, of: 'broker' }} />
            )}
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
            note={brokerNote}
            checked={ownCode}
            onChange={({ currentTarget: { checked } }) => {
              setOwnCode(checked)
              track('connector_order_viewed', {
                exchange: who,
                broker: checked,
              })
            }}
          />
          <p className="conn-broker">{brokerNote}</p>
        </>
      )}
    </div>
  )
}

type Shown = Omit<Line, 'of'> & { of?: Of | 'broker' }

function LineOf({ line: { name, value, of, also, why } }: { line: Shown }) {
  const [first, second] = also ? value.split('-') : [short(value)]
  return (
    <li>
      <code>{name}</code>
      <span title={value}>
        <Word of={of}>{first}</Word>
        {also && '-'}
        {also && <Word of={also}>{second}</Word>}
      </span>
      {why && <small>{why}</small>}
    </li>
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
  ownCode,
}: {
  who: string
  order: Leaves
  ownCode: boolean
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
      {ownCode && (
        <>
          {', {\n  broker: { code: '}
          <Word of="broker">'YOUR-CODE'</Word>
          {' },\n}'}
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
function travel(box: HTMLElement): (() => void) | undefined {
  if (reducedMotion()) return
  const from = new Map(
    [...box.querySelectorAll<HTMLElement>('pre [data-of]')].map((word) => [
      word.dataset.of,
      word.getBoundingClientRect(),
    ]),
  )
  const moves = [
    ...box.querySelectorAll<HTMLElement>('.conn-gets [data-of]'),
  ].flatMap((word, index) => {
    const start = from.get(word.dataset.of)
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
