// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A small desk to play with. Three things to do with it, the same three a real
 * workspace is made with: move a panel, stack two, add one more.
 *
 * It takes a panel where you grab it, shows what letting go would do while you
 * hold it, and says nothing is permanent.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Plus, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  FIRST_DESK,
  SPARE,
  isOn,
  put,
  seats,
  shapeOf,
  showPanel,
  take,
  targetAt,
} from './desk-layout'
import { PanelMarks } from './story-media'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import type { Box, Desk, Panel, Seat, Target, Zone } from './desk-layout'
import { drawDesk } from '@/lib/workspace-store/desk-drawing'
import { haptic } from '@/lib/haptics'
import { kick } from '@/lib/motion/travel'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** The board is drawn this wide; a drawn pixel is `--u`. */
const BOARD = 800
/** A panel in the hand. */
const HELD = { width: 210, height: 150 }
/** A press that moved less than this was a press. */
const SLACK = 5
const HOP_MS = 2600

const PANELS: Record<Panel, { type: string; nameKey: string }> = {
  chart: { type: 'chart', nameKey: 'panes.chart' },
  book: { type: 'orderbook', nameKey: 'panes.orderBook' },
  trade: { type: 'trade-entry', nameKey: 'panes.trade' },
  watch: { type: 'watchlist', nameKey: 'panes.watchlist' },
  positions: { type: 'positions', nameKey: 'panes.positions' },
  news: { type: 'news', nameKey: 'panes.news' },
  depth: { type: 'liquidation-map', nameKey: 'panes.marketDepth' },
  fear: { type: 'fear-greed', nameKey: 'panes.fearGreed' },
}
/** What the name and the edges of a panel take from its picture. */
const FRAME = { width: 28, height: 56 }

const ZONE_KEY: Record<Zone, string> = {
  center: 'layout.dropZone.addAsTab',
  top: 'layout.gridAbove',
  bottom: 'layout.gridBelow',
  left: 'layout.dropZone.newColumn',
  right: 'layout.dropZone.newColumn',
}

/** The three things to do, in the order they are asked. */
const GOALS = ['move', 'stack', 'add'] as const
type Goal = (typeof GOALS)[number]

const HOPPERS: ReadonlyArray<Panel> = ['watch', 'trade', 'book', 'positions']

const at = ({ x, y, width, height }: Box): CSSProperties => ({
  transform: `translate(calc(var(--u) * ${x.toFixed(1)}), calc(var(--u) * ${y.toFixed(1)}))`,
  width: `calc(var(--u) * ${width.toFixed(1)})`,
  height: `calc(var(--u) * ${height.toFixed(1)})`,
})

type Held = {
  panel: Panel
  fresh: boolean
  /** The desk without it. */
  rest: Desk
  target: Target | null
  /** The desk as it would be. */
  next: Desk
}

type Hand = {
  panel: Panel
  fresh: boolean
  from: { x: number; y: number }
  /** Where the hand has the panel, as a share of it. */
  grip: { x: number; y: number }
  /** In the pixels of the drawing. */
  x: number
  y: number
  lean: number
  raf: number
  moving: boolean
}

export function DeskGame({ onWon }: { onWon: () => void }) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const flying = useRef<HTMLDivElement>(null)
  const hand = useRef<Hand | null>(null)
  const ids = useRef(0)
  /** Where a panel comes from when it is let go: it flies home from there. */
  const landing = useRef<{ panel: Panel; from: Box } | null>(null)
  const [desk, setDesk] = useState(FIRST_DESK)
  const [held, setHeld] = useState<Held | null>(null)
  const [done, setDone] = useState<ReadonlyArray<Goal>>([])
  const [touched, setTouched] = useState(false)
  const won = done.length === GOALS.length

  const shown = held ? (held.target ? held.next : held.rest) : desk
  const places = useMemo(() => seats(shown), [shown])
  const ghost = held?.target
    ? places.find((seat) => seat.cell.panels.includes(held.panel))
    : undefined

  const newId = () => `n${++ids.current}`
  const panelNode = (panel: Panel) =>
    board.current?.querySelector<HTMLElement>(`[data-panel="${panel}"]`)

  const reach = (goal: Goal) => {
    if (done.includes(goal)) return
    haptic('impact')
    setDone([...done, goal])
    kick(root.current?.querySelector(`[data-goal="${goal}"]`), 1.4)
  }

  // The desk was put together: the panels hop in a wave from left to right.
  const tell = useRef(onWon)
  tell.current = onWon
  useEffect(() => {
    if (!won) return
    const wait = setTimeout(() => {
      haptic('success')
      if (!prefersReducedMotion()) {
        for (const node of board.current?.querySelectorAll<HTMLElement>(
          '[data-panel] > [data-face]',
        ) ?? []) {
          const box = node.getBoundingClientRect()
          node.animate(
            [
              { transform: 'none' },
              {
                transform: 'translateY(-14%) scale(1.02, 1.05) rotate(-1.6deg)',
                background: 'var(--field-magenta)',
                offset: 0.35,
              },
              {
                transform: 'translateY(2%) scale(1.01, .97)',
                background: 'var(--field-magenta)',
                offset: 0.65,
              },
              { transform: 'none' },
            ],
            {
              duration: 620,
              delay:
                box.left * 0.4 -
                (board.current?.getBoundingClientRect().left ?? 0) * 0.4 +
                box.top * 0.15,
              easing: 'ease-out',
            },
          )
        }
      }
      tell.current()
    }, 620)
    return () => clearTimeout(wait)
  }, [won])

  // Until it is touched, one panel at a time hops to say it can be picked up.
  useEffect(() => {
    if (touched || prefersReducedMotion()) return
    let turn = 0
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      panelNode(HOPPERS[turn++ % HOPPERS.length])
        ?.querySelector('[data-face]')
        ?.animate(
          [
            { transform: 'none' },
            {
              transform: 'translate(-7px, -15px) rotate(-3.5deg)',
              offset: 0.3,
            },
            {
              transform: 'translate(-4px, -11px) rotate(1.5deg)',
              offset: 0.55,
            },
            { transform: 'translateY(3px) scale(1.01, .97)', offset: 0.8 },
            { transform: 'none' },
          ],
          { duration: 760, easing: 'ease-out' },
        )
    }, HOP_MS)
    return () => clearInterval(timer)
  }, [touched])

  /** A point of the page, in the pixels of the drawing. */
  const drawn = (x: number, y: number) => {
    const box = board.current?.getBoundingClientRect()
    if (!box) return { x: 0, y: 0, scale: 1 }
    const scale = box.width / BOARD
    return { x: (x - box.left) / scale, y: (y - box.top) / scale, scale }
  }

  // The panel hangs from the hand and leans into the move.
  const swing = () => {
    const h = hand.current
    const node = flying.current
    if (!h || !node) return
    const last = Number(node.dataset.x ?? h.x)
    node.dataset.x = String(h.x)
    h.lean += (h.x - last - h.lean) * 0.28
    const turn = prefersReducedMotion()
      ? 0
      : Math.max(-11, Math.min(11, h.lean * 0.75))
    node.style.transformOrigin = `${h.grip.x * 100}% ${h.grip.y * 100}%`
    node.style.transform = `translate(calc(var(--u) * ${h.x - HELD.width * h.grip.x}), calc(var(--u) * ${h.y - HELD.height * h.grip.y})) rotate(${turn.toFixed(2)}deg)`
    h.raf = requestAnimationFrame(swing)
  }

  useLayoutEffect(() => {
    if (!held) return
    const h = hand.current
    if (h && !h.raf) swing()
  })

  // Let go: from where the hand was to its place.
  useLayoutEffect(() => {
    const coming = landing.current
    landing.current = null
    if (!coming || prefersReducedMotion()) return
    const node = panelNode(coming.panel)
    if (!node) return
    const from = at(coming.from)
    node.animate(
      [
        {
          transform: from.transform as string,
          width: from.width as string,
          height: from.height as string,
          zIndex: 20,
        },
        { zIndex: 20 },
      ],
      { duration: 340, easing: 'cubic-bezier(.3,1.35,.45,1)' },
    )
    node
      .querySelector('[data-face]')
      ?.animate(
        [
          { transform: 'scale(1.05, 1.07)' },
          { transform: 'scale(1.015, .94)', offset: 0.45 },
          { transform: 'scale(.995, 1.02)', offset: 0.75 },
          { transform: 'none' },
        ],
        { duration: 420, delay: 90, easing: 'ease-out' },
      )
  }, [desk, held])

  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || hand.current) return
    const start = event.target as Element
    const node = start.closest<HTMLElement>('[data-tab], [data-panel]')
    const chip = start.closest<HTMLElement>('[data-spare]')
    const panel = (chip?.dataset.spare ??
      node?.dataset.tab ??
      node?.dataset.panel) as Panel | undefined
    if (!panel) return
    const point = drawn(event.clientX, event.clientY)
    hand.current = {
      panel,
      fresh: !!chip,
      from: { x: event.clientX, y: event.clientY },
      grip: { x: 0.5, y: 0.3 },
      ...point,
      lean: 0,
      raf: 0,
      moving: false,
    }
  }

  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const h = hand.current
    if (!h) return
    if (!h.moving) {
      const far = Math.hypot(event.clientX - h.from.x, event.clientY - h.from.y)
      if (far < SLACK) return
      h.moving = true
      setTouched(true)
      event.currentTarget.setPointerCapture(event.pointerId)
      const seat = places.find((one) => one.cell.panels.includes(h.panel))
      if (!h.fresh && seat) {
        const share = (value: number, least: number, most: number) =>
          Math.max(least, Math.min(most, value))
        h.grip = {
          x: share((h.x - seat.x) / seat.width, 0.12, 0.88),
          y: share((h.y - seat.y) / seat.height, 0.08, 0.9),
        }
      }
    }
    const point = drawn(event.clientX, event.clientY)
    h.x = point.x
    h.y = point.y
    const rest = held?.rest ?? take(desk, h.panel)
    const target = targetAt(rest, h.x, h.y)
    const was = held?.target
    if (
      held &&
      was?.zone === target?.zone &&
      was?.cell === target?.cell &&
      was?.column === target?.column
    ) {
      return
    }
    setHeld({
      panel: h.panel,
      fresh: h.fresh,
      rest,
      target,
      next: target ? put(rest, h.panel, target, newId()) : rest,
    })
  }

  const let_go = () => {
    const h = hand.current
    hand.current = null
    if (!h) return
    cancelAnimationFrame(h.raf)
    if (!held) return
    landing.current = {
      panel: h.panel,
      from: {
        x: h.x - HELD.width * h.grip.x,
        y: h.y - HELD.height * h.grip.y,
        ...HELD,
      },
    }
    setHeld(null)
    if (!held.target) return
    setDesk(held.next)
    haptic('selection')
    if (held.fresh) reach('add')
    else if (held.target.zone === 'center') reach('stack')
    else if (shapeOf(held.next) !== shapeOf(desk)) reach('move')
  }

  const cancel = () => {
    if (hand.current) cancelAnimationFrame(hand.current.raf)
    hand.current = null
    setHeld(null)
  }

  /** A press on a spare one, or Enter: it takes a column at the end. */
  const add = (panel: Panel) => {
    setTouched(true)
    setDesk(
      put(
        desk,
        panel,
        { zone: 'right', cell: '', column: desk.at(-1)?.id ?? '' },
        newId(),
      ),
    )
    reach('add')
  }

  return (
    <div ref={root} className="tour-game" data-game="">
      <div
        ref={board}
        className="tour-board"
        data-holding={held ? '' : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={let_go}
        onPointerCancel={cancel}
      >
        {ghost && held?.target && (
          <div className="tour-ghost" style={at(ghost)}>
            <span>{t(ZONE_KEY[held.target.zone])}</span>
          </div>
        )}
        {(Object.keys(PANELS) as Array<Panel>).map((panel) => {
          if (panel === held?.panel) return null
          const seat = places.find((one) => one.cell.panels.includes(panel))
          if (!seat) return null
          const stack = seat.cell.panels.filter((one) => one !== held?.panel)
          const front = seat.cell.panels[seat.cell.front]
          const top = front === held?.panel ? stack.at(-1) : front
          if (panel !== top) return null
          return (
            <PanelTile
              key={panel}
              panel={panel}
              seat={seat}
              stack={stack}
              onShow={(one) => setDesk(showPanel(desk, one))}
            />
          )
        })}
        {held && (
          <div
            ref={flying}
            className="tour-panel"
            data-held=""
            style={{
              width: `calc(var(--u) * ${HELD.width})`,
              height: `calc(var(--u) * ${HELD.height})`,
            }}
          >
            <PanelFace panel={held.panel} size={HELD} calm />
            <b>{t(PANELS[held.panel].nameKey)}</b>
          </div>
        )}
        <div className="tour-spare">
          <span>{t('onboarding.workspaces.game.dragIn')}</span>
          {SPARE.filter((panel) => !isOn(shown, panel) || isHeld(held, panel))
            .filter((panel) => !isHeld(held, panel))
            .map((panel) => (
              <button
                key={panel}
                type="button"
                data-spare={panel}
                onClick={() => add(panel)}
              >
                <Plus strokeWidth={2.75} aria-hidden />
                {t(PANELS[panel].nameKey)}
              </button>
            ))}
          <button
            type="button"
            data-again=""
            aria-label={t('onboarding.workspaces.game.again')}
            title={t('onboarding.workspaces.game.again')}
            onClick={() => {
              setDesk(FIRST_DESK)
              setDone([])
            }}
          >
            <RotateCcw strokeWidth={2.25} aria-hidden />
          </button>
        </div>
      </div>
      <ol className="tour-goals" data-won={won ? '' : undefined}>
        {GOALS.map((goal, i) => {
          const reached = done.includes(goal)
          return (
            <li
              key={goal}
              data-goal={goal}
              data-done={reached ? '' : undefined}
            >
              <span aria-hidden>
                {reached ? <Check strokeWidth={3.25} /> : i + 1}
              </span>
              <b>
                {t(`onboarding.workspaces.game.${goal}`)}
                <small>{t(`onboarding.workspaces.game.${goal}Hint`)}</small>
              </b>
            </li>
          )
        })}
        <li className="tour-won" role="status">
          {won && (
            <>
              <b>{t('onboarding.workspaces.game.won')}</b>
              <span>{t('onboarding.workspaces.game.wonHint')}</span>
            </>
          )}
        </li>
      </ol>
    </div>
  )
}

const isHeld = (held: Held | null, panel: Panel) => held?.panel === panel

function PanelTile({
  panel,
  seat,
  stack,
  onShow,
}: {
  panel: Panel
  seat: Seat
  stack: Array<Panel>
  onShow: (panel: Panel) => void
}) {
  const { t } = useTranslation()
  return (
    <div
      className="tour-panel"
      data-panel={panel}
      data-loud={panel === 'chart' ? '' : undefined}
      style={at(seat)}
    >
      <PanelFace panel={panel} size={seat} />
      <p>
        {stack.map((one) =>
          one === panel ? (
            <b key={one}>{t(PANELS[one].nameKey)}</b>
          ) : (
            <button
              key={one}
              type="button"
              data-tab={one}
              onClick={() => onShow(one)}
            >
              {t(PANELS[one].nameKey)}
            </button>
          ),
        )}
      </p>
    </div>
  )
}

/** The card with its picture, which hops while the panel keeps its place. */
function PanelFace({
  panel,
  size,
  calm,
}: {
  panel: Panel
  size: { width: number; height: number }
  calm?: boolean
}) {
  const { type } = PANELS[panel]
  const width = Math.round(size.width - FRAME.width)
  const height = Math.round(size.height - FRAME.height)
  const [drawn] = useMemo(
    () =>
      drawDesk(
        {
          version: 1,
          columns: [
            {
              id: panel,
              widthPercent: 100,
              cells: [
                {
                  id: panel,
                  heightPercent: 100,
                  activeTabIndex: 0,
                  panes: [{ id: panel, type }],
                },
              ],
            },
          ],
        },
        { width, height, scale: 1.7, seed: 'tour' },
      ),
    [height, panel, type, width],
  )
  return (
    <div data-face="">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        aria-hidden
      >
        <PanelMarks marks={drawn.marks} calm={calm} />
      </svg>
    </div>
  )
}
