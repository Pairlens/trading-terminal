// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A desk with its real panels in it, small and only to be looked at.
 *
 * It is a board of its own size, laid out by the same arithmetic as the one
 * people trade on, and drawn smaller as a whole. Nothing in it can be pressed
 * or focused, it picks no account and remembers nothing (`BoardPicture`), and
 * all its panels read the one example the desk opens on.
 *
 * It lies over the drawing of the same desk and takes its place panel by
 * panel: one that is still loading, or has nothing to show here, stays drawn.
 */
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'

import { PicturePane } from './picture-pane'
import { useDeskExample } from './use-desk-example'
import type { DeskExample } from './use-desk-example'
import type { ReactNode } from 'react'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import type { PaneDefinition, TerminalLayout } from '@/lib/layout/types'
import {
  COLUMN_PAD,
  RULE,
  placeBoard,
} from '@/components/layout/board/geometry'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePaneNames } from '@/hooks/use-pane-names'
import { usePredictionDeskState } from '@/hooks/use-prediction-desk'
import { ActivePairProvider } from '@/lib/active-pair-context'
import { ActiveWalletProvider } from '@/lib/active-wallet-context'
import { ChartTerminalProvider } from '@/lib/chart-terminal-context'
import { LayoutContext } from '@/lib/layout/context'
import { BoardPictureProvider } from '@/lib/layout/board-picture'
import {
  FIRST_PARTY_PLUGIN_IDS,
  usePaneRegistry,
} from '@/lib/layout/pane-registry'
import { PredictionDeskProvider } from '@/lib/predictions/desk-context'
import { ServiceRegistry } from '@/lib/service-registry'
import { ServiceRegistryContext } from '@/lib/service-registry-context'
import { deskHue } from '@/lib/workspace-store/desk-hue'
import { paneShape } from '@/lib/workspace-store/desk-drawing'
import { PICTURE_SCOPE, pictureSize } from '@/lib/workspace-store/desk-picture'

const NOTHING = () => {}
/** The ground around the board, as in the window it would stand in. */
const EDGE = 8
/** How long it takes to come in over the drawing. */
const IN_MS = 200

export const LiveDesk = memo(function LiveDesk({
  template,
  onPoint,
  onStands,
}: {
  template: WorkspaceTemplate
  /** The panels under the pointer, for whoever says what they do. */
  onPoint?: (types: ReadonlyArray<string> | null) => void
  /** It covers the drawing under it, which can go. */
  onStands?: () => void
}) {
  const example = useDeskExample(template)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  const measure = useCallback((el: HTMLElement | null) => {
    if (!el) return
    const read = () =>
      setBox((was) =>
        was?.width === el.offsetWidth && was.height === el.offsetHeight
          ? was
          : { width: el.offsetWidth, height: el.offsetHeight },
      )
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const size = box?.width
    ? pictureSize(template.layout.columns.length, {
        width: box.width - EDGE * 2,
        height: box.height - EDGE * 2,
      })
    : null

  const stands = size !== null && example !== null
  useEffect(() => {
    if (!stands || !onStands) return
    const timer = setTimeout(onStands, IN_MS)
    return () => clearTimeout(timer)
  }, [stands, onStands])

  return (
    <div
      ref={measure}
      aria-hidden
      className="absolute inset-0 overflow-hidden rounded-xl"
    >
      {size && example ? (
        <div className="absolute inset-0 bg-background duration-200 animate-in fade-in-0 motion-reduce:animate-none">
          <div
            className="absolute isolate origin-top-left"
            style={{
              left: EDGE,
              top: EDGE,
              width: size.width,
              height: size.height,
              transform: `scale(${size.scale})`,
            }}
          >
            <Surroundings example={example}>
              <PictureBoard
                template={template}
                layout={example.layout}
                size={size}
                {...(onPoint ? { onPoint } : {})}
              />
            </Surroundings>
          </div>
        </div>
      ) : null}
    </div>
  )
})

/** Everything a panel asks for that a page around a real board would give. */
function Surroundings({
  example,
  children,
}: {
  example: DeskExample
  children: ReactNode
}) {
  const { layout, place, event } = example
  const board = useMemo(
    () => ({
      layout,
      dispatch: NOTHING,
      applyBoard: NOTHING,
      movePanes: NOTHING,
      addPane: NOTHING,
      board: { current: null },
    }),
    [layout],
  )
  const [services] = useState(() => new ServiceRegistry())
  return (
    <BoardPictureProvider value={true}>
      <ServiceRegistryContext value={services}>
        <LayoutContext value={board}>
          <ActiveWalletProvider initial={null}>
            {event ? (
              <OnEvent venue={event.market} eventKey={event.pairKey}>
                {children}
              </OnEvent>
            ) : (
              <OnPair place={place}>{children}</OnPair>
            )}
          </ActiveWalletProvider>
        </LayoutContext>
      </ServiceRegistryContext>
    </BoardPictureProvider>
  )
}

/** One feed for the whole board, whatever number of panels read it. */
function OnPair({
  place,
  children,
}: {
  place: DeskExample['place']
  children: ReactNode
}) {
  const { markets, defaultMarket } = useAvailableMarkets()
  return (
    <ActivePairProvider initial={place}>
      {place ? (
        <ChartTerminalProvider
          pairKey={place.pairKey}
          markets={markets}
          defaultMarket={defaultMarket}
          marketOverride={place.market}
          onMarketChange={NOTHING}
          stateScope={PICTURE_SCOPE}
        >
          {children}
        </ChartTerminalProvider>
      ) : (
        children
      )}
    </ActivePairProvider>
  )
}

function OnEvent({
  venue,
  eventKey,
  children,
}: {
  venue: string
  eventKey: string
  children: ReactNode
}) {
  const desk = usePredictionDeskState({
    venue,
    eventKey,
    selectedKey: '',
    onSelect: NOTHING,
  })
  const pairKey = desk.selected?.pairKey ?? ''
  const place = useMemo(() => ({ pairKey, market: venue }), [pairKey, venue])
  return (
    <PredictionDeskProvider desk={desk}>
      <OnPair place={place}>{children}</OnPair>
    </PredictionDeskProvider>
  )
}

/** Ours, and drawable: a website would open a window of its own over the page. */
function canMount(
  type: string,
  registry: ReturnType<typeof usePaneRegistry>,
): boolean {
  const owner = registry.getPluginForPane(type)
  return type !== 'web' && owner !== null && FIRST_PARTY_PLUGIN_IDS.has(owner)
}

/** After what the page is busy with. Safari has no `requestIdleCallback`. */
function whenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(work, { timeout: 250 })
    return () => cancelIdleCallback(id)
  }
  const id = window.setTimeout(work, 40)
  return () => clearTimeout(id)
}

function PictureBoard({
  template,
  layout,
  size,
  onPoint,
}: {
  template: WorkspaceTemplate
  layout: TerminalLayout
  size: { width: number; height: number; scale: number }
  onPoint?: (types: ReadonlyArray<string> | null) => void
}) {
  const registry = usePaneRegistry()
  const defs: Record<string, PaneDefinition> = registry.getDefinitions()
  const names = usePaneNames()
  const hue = deskHue(template.facets.assetClasses)

  const [natural, setNatural] = useState<ReadonlyMap<string, number>>(new Map())
  const onNatural = useCallback(
    (paneId: string, height: number) =>
      setNatural((was) =>
        was.get(paneId) === height ? was : new Map(was).set(paneId, height),
      ),
    [],
  )

  const { width, height } = size
  const placed = useMemo(
    () => placeBoard(layout, { w: width, h: height }, defs, natural),
    [layout, width, height, defs, natural],
  )

  // The one in the desk's colour while it is drawn, as on the card.
  const loud = useMemo(() => {
    const chart = placed.cells.find(
      ({ cell }) => paneShape(cell.panes[0].type) === 'chart',
    )
    const largest = placed.cells.reduce((best, one) =>
      one.w * one.h > best.w * best.h ? one : best,
    )
    return (chart ?? largest).cell.id
  }, [placed])

  // The chart first, then from large to small, one at a time: the page stays
  // as quick as it was.
  const [turn, setTurn] = useState(0)
  const order = useMemo(() => {
    const cells = [...placed.cells].sort(
      (a, b) =>
        Number(b.cell.id === loud) - Number(a.cell.id === loud) ||
        b.w * b.h - a.w * a.h,
    )
    return new Map(cells.map(({ cell }, i) => [cell.id, i]))
    // The order they start in, whatever their size becomes later.
  }, [layout, loud])
  const all = order.size
  useEffect(() => {
    if (turn >= all) return
    return whenIdle(() => startTransition(() => setTurn((n) => n + 1)))
  }, [turn, all])

  return (
    <>
      <div inert className="pointer-events-none absolute inset-0">
        {placed.columns.map((column) => (
          <div
            key={column.column.id}
            className="absolute rounded-board bg-card"
            style={{
              left: column.x,
              top: column.y,
              width: column.w,
              height: column.h,
            }}
          />
        ))}
        {placed.cells.map((cell) =>
          cell.at > 0 ? (
            <div
              key={`rule-${cell.cell.id}`}
              className="absolute h-px bg-(--pane-rule)"
              style={{ left: cell.x, top: cell.y - RULE / 2, width: cell.w }}
            />
          ) : null,
        )}
        {placed.cells.map((cell) => (
          <PicturePane
            key={cell.cell.id}
            placed={cell}
            mounted={
              (order.get(cell.cell.id) ?? 0) < turn &&
              canMount(cell.cell.panes[cell.cell.activeTabIndex].type, registry)
            }
            loud={cell.cell.id === loud}
            hue={hue}
            names={names}
            scale={size.scale}
            onNatural={onNatural}
          />
        ))}
      </div>
      {onPoint
        ? placed.cells.map((cell) => (
            <div
              key={`point-${cell.cell.id}`}
              onPointerEnter={() =>
                onPoint(cell.cell.panes.map((pane) => pane.type))
              }
              onPointerLeave={() => onPoint(null)}
              className="absolute rounded-board transition-colors duration-100 hover:bg-foreground/8"
              style={{
                left: cell.x - COLUMN_PAD,
                top: cell.y - COLUMN_PAD,
                width: cell.w + COLUMN_PAD * 2,
                height: cell.h + COLUMN_PAD * 2,
              }}
            />
          ))
        : null}
    </>
  )
}
