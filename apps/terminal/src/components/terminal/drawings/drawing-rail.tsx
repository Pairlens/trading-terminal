// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The drawing tools beside the chart: eight families, each showing the tool
 * that was used last. A press takes that one up, resting on it brings out the
 * rest of its family.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Layers,
  Magnet,
  MousePointer2,
  Pin,
  PinOff,
  Redo2,
  Star,
  Undo2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover } from '@base-ui/react/popover'
import { cn } from '@pairlens/ui'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@pairlens/ui/components/ui/context-menu'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import { ToolGlyph } from './tool-glyph'
import { ToolTray } from './tool-tray'
import { useDrawingCount } from './use-drawings'
import type { CSSProperties, PointerEvent, ReactNode, RefObject } from 'react'
import type {
  Chart,
  DrawingStyleDefaults,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'
import type {
  DrawingFamily,
  DrawingFamilyId,
  DrawingTool,
} from '@/lib/drawings/tools'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { ShortcutHint } from '@/components/shortcut-hints'
import {
  useKeybindingLabel,
  useKeybindingLabels,
} from '@/hooks/use-keybindings'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { drawingToolKey, useDrawingFavorites } from '@/lib/chart-drawing-tools'
import { drawingHue } from '@/lib/drawing-look'
import { ghostOf } from '@/lib/drawings/ghost'
import { hueVars } from '@/lib/drawings/hue'
import {
  DRAWING_FAMILIES,
  familyOfTool,
  findDrawingTool,
} from '@/lib/drawings/tools'
import { drawingToolCommandId } from '@/lib/keybindings/commands'

/** Passing over the toolbar on the way to the chart opens nothing. */
const REST_MS = 110
/** With one open, the next follows the pointer. */
const NEXT_MS = 40
/** Long enough to get from the button to the tray across the gap. */
const LEAVE_MS = 220

export type DrawingRailProps = {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  activeTool: DrawingToolType | null
  activeToolMeta?: Record<string, unknown> | null
  styles?: DrawingStyleDefaults
  onTool: (tool: DrawingToolType | null, meta?: Record<string, unknown>) => void
  /** A tool stays in hand after a drawing, until Escape. */
  keeps: boolean
  onKeeps: (keeps: boolean) => void
  magnet: boolean
  onMagnet: (on: boolean) => void
  listOpen: boolean
  onList: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

export function DrawingRail({
  chartRef,
  events,
  activeTool,
  activeToolMeta,
  styles,
  onTool,
  keeps,
  onKeeps,
  magnet,
  onMagnet,
  listOpen,
  onList,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: DrawingRailProps) {
  const { t } = useTranslation()
  const undoKeys = useKeybindingLabel('chart.undo')
  const redoKeys = useKeybindingLabel('chart.redo')
  const [favorites, toggleFavorite] = useDrawingFavorites()
  const activeKey = activeTool
    ? drawingToolKey(activeTool, activeToolMeta)
    : null
  const colorOf = useCallback(
    ({ tool }: DrawingTool) => styles?.[tool]?.color ?? drawingHue(tool),
    [styles],
  )

  // ── The tray ─────────────────────────────────────────────────────────

  const [open, setOpen] = useState<{
    family: DrawingFamily
    /** By a finger or a key, so it takes the focus and waits to be closed. */
    isPressed: boolean
  } | null>(null)
  const buttons = useRef(new Map<DrawingFamilyId, HTMLButtonElement>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // What is in it stays while it closes.
  const last = useRef(open)
  if (open) last.current = open
  const shown = last.current

  const wait = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => wait, [])

  const look = useCallback(
    (tool: DrawingTool | null) => {
      const chart = chartRef.current
      if (!chart) return
      const snapshot = chart.getSnapshot({ includeSeries: false })
      chart.executeCommand({
        type: 'previewDrawing',
        payload:
          tool &&
          ghostOf(tool, chart.data(), snapshot.viewport, {
            color: colorOf(tool),
            ...(['text', 'callout'].includes(tool.tool) && {
              content: t('chart.drawing.yourWords'),
            }),
          }),
      })
    },
    [chartRef, colorOf, t],
  )

  const shut = useCallback(() => {
    wait()
    setOpen(null)
    look(null)
  }, [look])

  const pick = ({ key, tool, meta }: DrawingTool) => {
    shut()
    // The same one again: it stays in hand. Once more, and it is put away.
    if (key !== activeKey) onTool(tool, meta)
    else if (!keeps) onKeeps(true)
    else onTool(null)
  }

  const pointAt = (family: DrawingFamily) => {
    wait()
    if (open?.family === family) return
    timer.current = setTimeout(
      () => {
        look(null)
        setOpen({ family, isPressed: false })
      },
      open ? NEXT_MS : REST_MS,
    )
  }

  const pointAway = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || open?.isPressed) return
    wait()
    timer.current = setTimeout(shut, LEAVE_MS)
  }

  return (
    <div className="draw-rail-place">
      <div
        className="draw-rail"
        role="toolbar"
        aria-orientation="vertical"
        aria-label={t('settings.keyboard.categories.drawing')}
      >
        <RailButton
          label={t('chart.drawing.selectPan')}
          keys="Esc"
          pressed={activeTool === null}
          onClick={() => onTool(null)}
        >
          <MousePointer2 />
        </RailButton>
        <i aria-hidden className="draw-rail-rule" />

        {/* Scrolls on its own, so a short pane keeps what is below in reach. */}
        <div className="draw-rail-tools no-scrollbar">
          <Favorites
            favorites={favorites}
            activeKey={activeKey}
            colorOf={colorOf}
            onPick={pick}
            onRemove={toggleFavorite}
          />
          {DRAWING_FAMILIES.map((family) => (
            <FamilyButton
              key={family.id}
              family={family}
              activeKey={activeKey}
              keeps={keeps}
              isOpen={open?.family === family}
              colorOf={colorOf}
              buttonRef={(element) => {
                if (element) buttons.current.set(family.id, element)
                else buttons.current.delete(family.id)
              }}
              onPick={pick}
              onPoint={() => pointAt(family)}
              onLeave={pointAway}
              onOpen={() => {
                wait()
                setOpen({ family, isPressed: true })
              }}
            />
          ))}
        </div>

        <div className="draw-rail-more">
          <RailButton
            small
            label={t('chart.drawing.magnet')}
            hint={t('chart.drawing.magnetHint')}
            pressed={magnet}
            onClick={() => onMagnet(!magnet)}
          >
            <Magnet />
          </RailButton>
          <RailButton
            small
            label={t('chart.drawing.keep')}
            hint={t(keeps ? 'chart.drawing.keepOn' : 'chart.drawing.keepOff')}
            pressed={keeps}
            onClick={() => onKeeps(!keeps)}
          >
            {keeps ? <Pin /> : <PinOff />}
          </RailButton>
          <RailButton
            small
            label={t('chart.drawing.list.open')}
            pressed={listOpen}
            onClick={onList}
          >
            <Layers />
            <Count chartRef={chartRef} events={events} />
          </RailButton>
          <RailButton
            small
            label={t('chart.drawing.undo')}
            keys={undoKeys}
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Undo2 />
          </RailButton>
          <RailButton
            small
            label={t('chart.drawing.redo')}
            keys={redoKeys}
            disabled={!canRedo}
            onClick={onRedo}
          >
            <Redo2 />
          </RailButton>
        </div>
      </div>

      <Popover.Root
        open={open !== null}
        onOpenChange={(isOpen, details) => {
          if (isOpen) return
          // Its own button knows what a press on it means.
          const { target } = details.event
          if (
            details.reason === 'outside-press' &&
            target instanceof Node &&
            shown &&
            buttons.current.get(shown.family.id)?.contains(target)
          ) {
            return
          }
          // This Esc is spent, or the chart puts the tool away with it.
          if (details.reason === 'escape-key') details.event.preventDefault()
          shut()
        }}
      >
        <Popover.Portal>
          <Popover.Positioner
            anchor={() =>
              (shown && buttons.current.get(shown.family.id)) ?? null
            }
            side="right"
            align="start"
            alignOffset={-8}
            sideOffset={5}
            collisionPadding={8}
            className="isolate z-50 outline-none"
          >
            <Popover.Popup
              className="draw-tray"
              initialFocus={open?.isPressed ?? false}
              finalFocus={open?.isPressed ?? false}
              onPointerEnter={wait}
              onPointerLeave={pointAway}
              // The pane takes the focus on every press on the chart.
              onPointerDown={(event) => event.stopPropagation()}
            >
              {shown ? (
                <ToolTray
                  key={shown.family.id}
                  family={shown.family}
                  activeKey={activeKey}
                  colorOf={colorOf}
                  isFavorite={(key) => favorites.includes(key)}
                  onToggleFavorite={toggleFavorite}
                  onPick={pick}
                  onLook={look}
                />
              ) : null}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}

/** How many there are, on its own: every stroke changes the drawings. */
function Count({
  chartRef,
  events,
}: Pick<DrawingRailProps, 'chartRef' | 'events'>) {
  const count = useDrawingCount(chartRef, events)
  return count > 0 ? (
    <span className="draw-rail-count">{count > 99 ? '99+' : count}</span>
  ) : null
}

function FamilyButton({
  family,
  activeKey,
  keeps,
  isOpen,
  colorOf,
  buttonRef,
  onPick,
  onPoint,
  onLeave,
  onOpen,
}: {
  family: DrawingFamily
  activeKey: string | null
  keeps: boolean
  isOpen: boolean
  colorOf: (tool: DrawingTool) => string
  buttonRef: (element: HTMLButtonElement | null) => void
  onPick: (tool: DrawingTool) => void
  onPoint: () => void
  onLeave: (event: PointerEvent) => void
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const keybindingLabel = useKeybindingLabels()
  const [lastKey, setLastKey] = usePersistedState<string>(
    `drawing-last-${family.id}`,
    family.tools[0].key,
  )
  const active =
    activeKey && familyOfTool(activeKey) === family
      ? findDrawingTool(activeKey)
      : undefined
  const remembered =
    family.tools.find(({ key }) => key === lastKey) ?? family.tools[0]
  const tool = active ?? remembered
  // From the tray, a key or the assistant: the last one used is the last one.
  const used = active?.key
  useEffect(() => {
    if (used) setLastKey(used)
  }, [used, setLastKey])

  /** A finger cannot rest on it, so its press opens the tray. */
  const byTouch = useRef(false)

  return (
    <button
      ref={buttonRef}
      type="button"
      className="draw-rail-button draw-hue"
      data-active={active ? '' : undefined}
      data-open={isOpen || undefined}
      style={hueVars(colorOf(tool))}
      aria-label={`${t(family.labelKey)}: ${t(tool.labelKey)}`}
      aria-pressed={active !== undefined}
      aria-expanded={isOpen}
      aria-haspopup="dialog"
      onPointerDown={(event) => {
        byTouch.current = event.pointerType === 'touch'
      }}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') onPoint()
      }}
      onPointerLeave={onLeave}
      onClick={(event) => {
        // A key has no pointer, whatever pressed it before.
        if (byTouch.current && event.detail > 0) onOpen()
        else onPick(tool)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowRight') return
        event.preventDefault()
        onOpen()
      }}
    >
      <ToolGlyph name={tool.key} />
      {active && keeps ? (
        <span className="draw-rail-pin">
          <Pin aria-hidden />
        </span>
      ) : null}
      <ShortcutHint keys={keybindingLabel(drawingToolCommandId(tool.tool))} />
    </button>
  )
}

/** The ones somebody put a star on, above everybody's. */
function Favorites({
  favorites,
  activeKey,
  colorOf,
  onPick,
  onRemove,
}: {
  favorites: ReadonlyArray<string>
  activeKey: string | null
  colorOf: (tool: DrawingTool) => string
  onPick: (tool: DrawingTool) => void
  onRemove: (key: string) => void
}) {
  const { t } = useTranslation()
  const keybindingLabel = useKeybindingLabels()
  // One that came from a newer version is kept and not shown.
  const tools = favorites.flatMap((key) => findDrawingTool(key) ?? [])
  if (tools.length === 0) return null

  return (
    <>
      {tools.map((tool) => {
        const keys = keybindingLabel(drawingToolCommandId(tool.tool))
        const name = t(tool.labelKey)
        return (
          <ContextMenu key={tool.key}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <ContextMenuTrigger
                    render={
                      <button
                        type="button"
                        className="draw-rail-button draw-hue"
                        data-active={tool.key === activeKey || undefined}
                        style={hueVars(colorOf(tool)) as CSSProperties}
                        aria-label={name}
                        aria-pressed={tool.key === activeKey}
                        onClick={() => onPick(tool)}
                      />
                    }
                  />
                }
              >
                <ToolGlyph name={tool.key} />
                <ShortcutHint keys={keys} />
              </TooltipTrigger>
              <TooltipContent side="right" className="flex items-center gap-2">
                {name}
                {keys ? <Kbd className="ml-1">{keys}</Kbd> : null}
              </TooltipContent>
            </Tooltip>
            <ContextMenuContent>
              <ContextMenuItem onClick={() => onRemove(tool.key)}>
                <Star className="size-3.5" />
                {t('chart.drawing.removeFromFavorites')}
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        )
      })}
      <i aria-hidden className="draw-rail-rule" />
    </>
  )
}

function RailButton({
  label,
  hint = label,
  keys = '',
  small = false,
  pressed,
  disabled = false,
  onClick,
  children,
}: {
  label: string
  /** Said while the pointer rests on it, where the name alone is too short. */
  hint?: string
  keys?: string
  small?: boolean
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn('draw-rail-button', small && 'draw-rail-small')}
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        {children}
        {small && keys ? <ShortcutHint keys={keys} /> : null}
      </TooltipTrigger>
      <TooltipContent side="right" className="flex items-center gap-2">
        {hint}
        {keys ? <Kbd className="ml-1">{keys}</Kbd> : null}
      </TooltipContent>
    </Tooltip>
  )
}
