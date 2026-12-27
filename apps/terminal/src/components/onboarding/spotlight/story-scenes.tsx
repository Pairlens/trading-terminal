// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pages of the tour that say what Pairlens is. None of them is a film:
 * you open the stripes, send the orders, pull the limit and try to give your
 * keys away.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, Check, Coins, Hand, KeyRound, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DeskGame } from './desk-game'
import {
  ASSETS,
  ORDERS,
  PanelMarks,
  PullBar,
  VENUES,
  inWords,
} from './story-media'
import { TourWords, lineToFit } from './tour-words'
import type { CSSProperties, PointerEvent } from 'react'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { drawDesk } from '@/lib/workspace-store/desk-drawing'
import { BUILTIN_WORKSPACE_TEMPLATES } from '@/lib/workspace-store/catalog'
import { templateName } from '@/lib/workspace-store/template-labels'
import { haptic } from '@/lib/haptics'
import { kick, shake } from '@/lib/motion/travel'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** Goes through a list by itself until somebody takes over. */
function useShowcase(count: number, everyMs: number) {
  const [at, setAt] = useState(0)
  const [taken, setTaken] = useState(false)
  useEffect(() => {
    if (taken || prefersReducedMotion()) return
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') setAt((n) => n + 1)
    }, everyMs)
    return () => clearInterval(timer)
  }, [everyMs, taken])
  return {
    at: at % count,
    turn: at,
    pick: (next: number) => {
      setTaken(true)
      setAt((now) => now - (now % count) + next)
    },
    take: () => setTaken(true),
  }
}

// ── Seven classes ────────────────────────────────────────────────────

export function ClassesPage() {
  const { t, i18n } = useTranslation()
  const show = useShowcase(ASSETS.length, 2600)
  return (
    <>
      <TourWords id="oneTerminal" />
      <div className="tour-stripes">
        {ASSETS.map(({ id, Icon, fill, picture, round, price }, i) => (
          <button
            key={id}
            type="button"
            className={fill}
            aria-pressed={show.at === i}
            onClick={() => show.pick(i)}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') show.pick(i)
            }}
          >
            <Icon strokeWidth={2.25} aria-hidden />
            <b>{t(`discovery.sections.${id}`)}</b>
            <span>
              <img src={picture} alt="" data-round={round ? '' : undefined} />
              <strong>{price(i18n.language)}</strong>
              <small>{t(`onboarding.oneTerminal.examples.${id}`)}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  )
}

// ── Straight to the exchange ─────────────────────────────────────────

/** Orders on the pile that can be seen under the first. */
const PILE = 3

export function RoutingPage({ phone }: { phone: boolean }) {
  const { t, i18n } = useTranslation()
  const [venue, setVenue] = useState(0)
  const [sent, setSent] = useState(0)
  const [mine, setMine] = useState(false)

  const send = (to: number) => {
    setVenue(to)
    setSent((n) => n + 1)
  }
  // It sends one itself every now and then until you press an exchange.
  useEffect(() => {
    if (mine || prefersReducedMotion()) return
    const next = () => {
      if (document.visibilityState === 'hidden') return
      setSent((n) => {
        setVenue(n % VENUES.length)
        return n + 1
      })
    }
    const first = setTimeout(next, 900)
    const timer = setInterval(next, 2300)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [mine])

  const x = 81 + venue * 48
  const y = 53 + venue * 130
  const slips = Array.from({ length: PILE + 1 }, (_, i) => sent - 1 + i)
  return (
    <>
      <TourWords id="routing" />
      <div
        className="tour-routing"
        style={
          {
            '--dx': `calc(var(--u) * ${x - 201})`,
            '--dy': `calc(var(--u) * ${y - 378})`,
          } as CSSProperties
        }
      >
        <svg
          viewBox={phone ? '0 0 402 460' : '0 0 800 756'}
          fill="none"
          stroke="currentColor"
          strokeWidth={phone ? 9 : 10}
          strokeLinecap="round"
          aria-hidden
        >
          <path
            style={{
              d: `path("${
                phone
                  ? `M201 234C201 158 ${x} 192 ${x} 100`
                  : `M240 378C410 378 390 ${y} 560 ${y}`
              }")`,
            }}
          />
        </svg>
        <div className="tour-device">
          <b>{t('onboarding.routing.scene.device')}</b>
        </div>
        {slips.map((n) => {
          if (n < 0) return null
          const order = ORDERS[n % ORDERS.length]
          const place = n - sent
          return (
            <div
              key={n}
              className="tour-slip"
              data-place={place < 0 ? 'sent' : place}
              aria-hidden={place !== 0}
            >
              <b>
                {t(
                  order.side === 'buy'
                    ? 'terminal.trade.buyAsset'
                    : 'terminal.trade.sellAsset',
                  { asset: order.coin },
                )}
              </b>
              <span>
                {inWords(order.amount, i18n.language, order.decimals)}{' '}
                {order.coin}
              </span>
              <span>{inWords(order.value, i18n.language)} USDT</span>
              <span>
                {order.limit === undefined
                  ? t('terminal.trade.orderTypeMarket')
                  : `${t('terminal.trade.orderTypeLimit')} ${inWords(order.limit, i18n.language, 4)}`}
              </span>
              <img src={order.picture} alt="" />
            </div>
          )
        })}
        <div className="tour-venues">
          {VENUES.map(({ id, name }, i) => (
            <button
              key={id}
              type="button"
              aria-label={t('onboarding.routing.scene.send', { venue: name })}
              data-on={venue === i ? '' : undefined}
              onClick={() => {
                haptic('selection')
                setMine(true)
                send(i)
              }}
            >
              <PluginMark id={id} />
              <b>{name}</b>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

// ── The limit ────────────────────────────────────────────────────────

const ORDER_VALUE = 2500
const LIMIT = { min: 500, max: 6000, step: 100, start: 4000 }

export function AssistantPage() {
  const { t, i18n } = useTranslation()
  const [limit, setLimit] = useState(LIMIT.start)
  const allowed = limit >= ORDER_VALUE
  const money = (value: number) => `${inWords(value, i18n.language, 0)} USDT`
  const Verdict = allowed ? Check : Hand
  return (
    <>
      <TourWords id="copilot" />
      <div className="tour-assistant">
        <p>
          {t('onboarding.copilot.scene.question', {
            price: inWords(47300, i18n.language, 0),
            amount: money(ORDER_VALUE),
          })}
        </p>
        <dl>
          <dt>{t('onboarding.copilot.scene.buy')}</dt>
          <dd>
            {t('onboarding.copilot.scene.buyAt', {
              amount: `${inWords(0.0527, i18n.language, 4)} BTC`,
              price: inWords(47399.9, i18n.language),
            })}
          </dd>
          <dt>{t('onboarding.copilot.scene.stop')}</dt>
          <dd>{inWords(46480, i18n.language)}</dd>
          <dt>{t('onboarding.copilot.scene.target')}</dt>
          <dd>{inWords(49150, i18n.language)}</dd>
        </dl>
        <strong
          key={String(allowed)}
          role="status"
          data-allowed={allowed ? '' : undefined}
        >
          <Verdict strokeWidth={allowed ? 3 : 2.5} aria-hidden />
          {t(
            allowed
              ? 'onboarding.copilot.scene.within'
              : 'onboarding.copilot.scene.over',
          )}
        </strong>
      </div>
      <div className="tour-limit">
        <p>
          <span>{t('onboarding.copilot.scene.limit')}</span>
          <b>{money(limit)}</b>
        </p>
        <PullBar
          label={t('onboarding.copilot.scene.limit')}
          text={money(limit)}
          value={limit}
          min={LIMIT.min}
          max={LIMIT.max}
          step={LIMIT.step}
          share={(value) => value / LIMIT.max}
          valueAt={(share) => share * LIMIT.max}
          onChange={(next) => {
            if (next >= ORDER_VALUE !== allowed) haptic('impact')
            setLimit(next)
          }}
          mark={ORDER_VALUE / LIMIT.max}
        />
      </div>
    </>
  )
}

// ── Desks ────────────────────────────────────────────────────────────

/** From one chart to a wall of them. */
const DESKS = [
  'template:chart-focus',
  'template:three-timeframes',
  'template:scalpers-cockpit',
  'template:bitcoin',
  'template:classic-terminal',
].flatMap(
  (id) => BUILTIN_WORKSPACE_TEMPLATES.find((one) => one.id === id) ?? [],
)
const DESK_SIZE = { width: 352, height: 232 }

export function WorkspacesPage({ phone }: { phone: boolean }) {
  const [won, setWon] = useState(false)
  return (
    <>
      <TourWords id="workspaces" className={won ? 'tour-cheer' : undefined} />
      {phone ? <DeskSlider /> : <DeskGame onWon={() => setWon(true)} />}
    </>
  )
}

/** A thumb is too thick to move a panel on a desk this small. */
function DeskSlider() {
  const { t } = useTranslation()
  const [at, setAt] = useState(3)
  const desk = DESKS[at]
  const panes = useMemo(
    () =>
      drawDesk(desk.layout, {
        ...DESK_SIZE,
        gap: 5,
        scale: 1.1,
        seed: desk.id,
      }),
    [desk],
  )
  const name = templateName(t, desk)
  const count = desk.layout.columns.reduce(
    (sum, column) =>
      sum + column.cells.reduce((all, cell) => all + cell.panes.length, 0),
    0,
  )
  return (
    <div className="tour-desks">
      <svg
        key={desk.id}
        viewBox={`0 0 ${DESK_SIZE.width} ${DESK_SIZE.height}`}
        aria-hidden
      >
        {panes.map((pane) => (
          <g key={`${pane.x}:${pane.y}`} data-loud={pane.loud ? '' : undefined}>
            <rect
              x={pane.x}
              y={pane.y}
              width={pane.width}
              height={pane.height}
              rx={pane.radius}
            />
            <PanelMarks marks={pane.marks} />
          </g>
        ))}
      </svg>
      <p>
        <b>{name}</b>
        <span>{t('pluginStore.panelCount', { count })}</span>
      </p>
      <PullBar
        label={t('onboarding.workspaces.slider')}
        text={name}
        value={at}
        min={0}
        max={DESKS.length - 1}
        step={1}
        share={(value) => 0.075 + value * 0.23}
        valueAt={(share) => (share - 0.04) / 0.23}
        onChange={(next) => {
          haptic('selection')
          setAt(next)
        }}
      >
        {DESKS.map((one, i) => (
          <em
            key={one.id}
            style={{ '--at': 0.04 + i * 0.23 } as CSSProperties}
          />
        ))}
      </PullBar>
    </div>
  )
}

// ── What stays ───────────────────────────────────────────────────────

const BELONGINGS = [
  { id: 'keys', Icon: KeyRound, fill: 'bg-field-gold' },
  { id: 'wallets', Icon: Wallet, fill: 'bg-field-iris' },
  { id: 'balances', Icon: Coins, fill: 'bg-field-green' },
  { id: 'ai', Icon: Bot, fill: 'bg-field-magenta' },
] as const

export function PrivacyPage() {
  const { t } = useTranslation()
  const servers = useRef<HTMLDivElement>(null)
  const never = useRef<HTMLElement>(null)
  const start = useRef({ x: 0, y: 0 })
  const [held, setHeld] = useState<string | null>(null)
  const [over, setOver] = useState(false)

  const refuse = () => {
    haptic('warning')
    kick(never.current, 2)
    shake(servers.current)
  }
  const isOver = (event: PointerEvent) => {
    const box = servers.current?.getBoundingClientRect()
    return (
      !!box &&
      event.clientX > box.left &&
      event.clientX < box.right &&
      event.clientY > box.top &&
      event.clientY < box.bottom
    )
  }
  const letGo = (event: PointerEvent<HTMLButtonElement>) => {
    if (held === null) return
    event.currentTarget.style.translate = ''
    if (event.type === 'pointerup' && isOver(event)) refuse()
    setHeld(null)
    setOver(false)
  }

  return (
    <>
      <TourWords id="privacy" />
      <div className="tour-private">
        <div ref={servers} data-hot={over ? '' : undefined}>
          <h2
            style={lineToFit(
              t('onboarding.privacy.scene.servers'),
              { size: 38, width: 256 },
              { size: 27, width: 330 },
            )}
          >
            {t('onboarding.privacy.scene.servers')}
          </h2>
          <b ref={never}>{t('onboarding.privacy.scene.never')}</b>
        </div>
        <div>
          <h2
            style={lineToFit(
              t('onboarding.privacy.scene.device'),
              { size: 38, width: 374 },
              { size: 27, width: 330 },
            )}
          >
            {t('onboarding.privacy.scene.device')}
          </h2>
          <p>{t('onboarding.privacy.points.1')}</p>
        </div>
        {BELONGINGS.map(({ id, Icon, fill }, i) => (
          <button
            key={id}
            type="button"
            className={fill}
            style={{ '--i': i } as CSSProperties}
            data-held={held === id ? '' : undefined}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.currentTarget.setPointerCapture(event.pointerId)
              start.current = { x: event.clientX, y: event.clientY }
              setHeld(id)
            }}
            onPointerMove={(event) => {
              if (held !== id) return
              const dx = event.clientX - start.current.x
              const dy = event.clientY - start.current.y
              event.currentTarget.style.translate = `${dx}px ${dy}px`
              setOver(isOver(event))
            }}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            // From the keyboard: it tries, and comes back.
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              shake(event.currentTarget)
              refuse()
            }}
          >
            <Icon strokeWidth={2.25} aria-hidden />
            {t(`onboarding.privacy.scene.items.${id}`)}
          </button>
        ))}
      </div>
    </>
  )
}
