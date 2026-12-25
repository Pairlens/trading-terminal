// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The canvas under a flow.
 *
 * It keeps nothing of the flow itself: steps and wires are read from the draft
 * at every render, so an undo, a level dragged on the plan beside it and the
 * assistant's own edits show without anything being copied over. What it does
 * keep is what only a canvas knows: how large each step came out, and where
 * the ones under the hand are right now.
 */
import {
  MiniMap,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  useViewportStore,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './flow.css'
import {
  Maximize,
  Minus,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  WandSparkles,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { CanvasDotGrid } from './canvas-dot-grid'
import { FlowEdge } from './flow-edge'
import { useFlowActions, useFlowState } from './flow-editor'
import { FlowPalette, takeDraggedStep } from './flow-palette'
import type {
  EdgeTypes,
  Node,
  NodeTypes,
  OnEdgesChange,
  OnNodesChange,
} from '@xyflow/react'
import type { ComponentType, DragEvent, ReactNode } from 'react'
import type { FlowWire } from './flow-edge'
import type { PaletteItem } from './flow-palette'
import type { Box, Spot } from '@/lib/steps/graph-place'
import { GRID, STEP_WIDTH, unreachable } from '@/lib/steps/graph-place'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

const EDGE_TYPES: EdgeTypes = { wire: FlowEdge as EdgeTypes[string] }
/** Clear of the buttons at the top and the palette at the bottom. */
const FIT = {
  maxZoom: 1,
  minZoom: 0.35,
  padding: { top: '64px', bottom: '92px', left: '36px', right: '36px' },
} as const

type Size = { width: number; height: number }

export function FlowCanvas({
  nodeTypes,
  palette,
  circles,
  children,
}: {
  /** How each step type is drawn, by type. */
  nodeTypes: Record<string, ComponentType>
  palette: Array<PaletteItem>
  /** The wires that are part of a loop. */
  circles: ReadonlySet<string>
  /** More buttons at the top right. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const flow = useReactFlow()
  const { resolvedTheme } = useTheme()
  const editor = useFlowActions()
  const { steps, edges, selected, canUndo, canRedo } = useFlowState()
  const stage = useRef<HTMLDivElement>(null)

  const [sizes, setSizes] = useState<ReadonlyMap<string, Size>>(new Map())
  const [held, setHeld] = useState<ReadonlyMap<string, Spot>>(new Map())
  const [menu, setMenu] = useState<{
    kind: 'step' | 'wire'
    id: string
    x: number
    y: number
  } | null>(null)

  const { isFixed, isRoot, define } = editor.rules
  const lost = useMemo(
    () =>
      unreachable(
        steps,
        edges,
        steps.filter(isRoot).map((step) => step.id),
      ),
    [steps, edges, isRoot],
  )

  const nodes = useMemo<Array<Node>>(
    () =>
      steps.map((step) => ({
        id: step.id,
        type: step.type,
        position: held.get(step.id) ?? step.position,
        data: step.data,
        selected: selected.has(step.id),
        dragging: held.has(step.id),
        deletable: !isFixed(step),
        measured: sizes.get(step.id),
        className: lost.has(step.id) ? 'opacity-50' : undefined,
      })),
    [steps, held, selected, sizes, lost, isFixed],
  )
  const wires = useMemo<Array<FlowWire>>(() => {
    const typeOf = new Map(steps.map((step) => [step.id, step.type]))
    return edges.map((edge) => ({
      id: edge.id,
      type: 'wire',
      source: edge.source,
      target: edge.target,
      // A step with one way out draws it without a name, whatever name an
      // edge from elsewhere gave it.
      sourceHandle:
        (define(typeOf.get(edge.source) ?? '')?.handles.outputs.length ?? 0) > 1
          ? edge.sourceHandle
          : undefined,
      selected: selected.has(edge.id),
      data: { circle: circles.has(edge.id) },
    }))
  }, [steps, edges, selected, circles, define])

  const pick = useCallback(
    (changes: Array<{ id: string; selected: boolean }>) => {
      if (changes.length === 0) return
      const next = new Set(selected)
      for (const change of changes)
        if (change.selected) next.add(change.id)
        else next.delete(change.id)
      editor.select(next)
    },
    [editor, selected],
  )

  const onNodesChange = useCallback<OnNodesChange>(
    (changes) => {
      const measured = changes.getByType('dimensions')
      if (measured.length > 0)
        setSizes((before) => {
          const after = new Map(before)
          for (const { id, dimensions } of measured)
            if (dimensions) after.set(id, dimensions)
          return after
        })

      const moves = changes.getByType('position')
      if (moves.length > 0) {
        const live = new Map(held)
        const done = new Map<string, Spot>()
        for (const { id, position, dragging } of moves) {
          if (dragging) {
            if (position) live.set(id, position)
            continue
          }
          // Let go, or moved with the arrow keys.
          const spot = position ?? live.get(id)
          live.delete(id)
          const from = steps.find((step) => step.id === id)?.position
          if (spot && from && (spot.x !== from.x || spot.y !== from.y))
            done.set(id, spot)
        }
        editor.move(done)
        setHeld(live)
      }

      // A plugin's step may still write its settings the canvas's way.
      for (const { id, data } of changes.getByType('data'))
        editor.change(id, data)
      for (const { id, item } of changes.getByType('replace'))
        editor.change(id, item.data)

      pick(changes.getByType('select'))
    },
    [editor, held, pick, steps],
  )
  const onEdgesChange = useCallback<OnEdgesChange<FlowWire>>(
    (changes) => pick(changes.getByType('select')),
    [pick],
  )

  const boxes = useCallback(
    (): Array<Box> =>
      steps.map((step) => ({
        id: step.id,
        ...step.position,
        width: sizes.get(step.id)?.width ?? STEP_WIDTH,
        height: sizes.get(step.id)?.height ?? 178,
      })),
    [sizes, steps],
  )

  /** Brings a step into view, if it is not there already. */
  const show = useCallback(() => {
    // Once it is on the canvas and has been measured.
    setTimeout(() => {
      const view = stage.current?.getBoundingClientRect()
      if (!view) return
      const out = flow.getNodes().some((node) => {
        const from = flow.flowToScreenPosition(node.position)
        const to = flow.flowToScreenPosition({
          x: node.position.x + (node.measured?.width ?? STEP_WIDTH),
          y: node.position.y + (node.measured?.height ?? 178),
        })
        return (
          from.x < view.left ||
          from.y < view.top ||
          to.x > view.right ||
          to.y > view.bottom - 70
        )
      })
      if (out)
        void flow.fitView({
          ...FIT,
          duration: prefersReducedMotion() ? 0 : 260,
        })
    }, 80)
  }, [flow])

  useEffect(() => editor.attach({ boxes, show }), [boxes, editor, show])

  const add = useCallback(
    (type: string, at?: Spot) => {
      const from = steps.find((step) => selected.has(step.id))?.id ?? null
      editor.add(type, { at, from })
    },
    [editor, selected, steps],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const target = event.target as HTMLElement | null
      // Typing has an undo of its own.
      if (target?.closest('input, textarea, [contenteditable]')) return
      event.preventDefault()
      if (key === 'y' || event.shiftKey) editor.redo()
      else editor.undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor])

  const drop = (event: DragEvent) => {
    event.preventDefault()
    const type = takeDraggedStep(event)
    if (!type) return
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    add(type, {
      x: Math.round((at.x - STEP_WIDTH / 2) / GRID) * GRID,
      y: Math.round((at.y - 20) / GRID) * GRID,
    })
  }

  const menuStep = steps.find((step) => step.id === menu?.id)

  return (
    <div
      ref={stage}
      className="flow-canvas @container/canvas relative min-h-0 flex-1 select-none"
    >
      <ReactFlow
        nodes={nodes}
        edges={wires}
        nodeTypes={nodeTypes as NodeTypes}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={(edge) => editor.connect(edge)}
        // Steps and their wires leave together, as one thing to undo.
        onBeforeDelete={({ nodes: gone, edges: cut }) => {
          editor.remove(
            gone.map((node) => node.id),
            cut.map((edge) => edge.id),
          )
          return Promise.resolve(false)
        }}
        onNodeContextMenu={(event, node) => {
          event.preventDefault()
          setMenu({
            kind: 'step',
            id: node.id,
            x: event.clientX,
            y: event.clientY,
          })
        }}
        onEdgeContextMenu={(event, edge) => {
          event.preventDefault()
          setMenu({
            kind: 'wire',
            id: edge.id,
            x: event.clientX,
            y: event.clientY,
          })
        }}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
        }}
        onDrop={drop}
        fitView
        fitViewOptions={FIT}
        minZoom={0.2}
        maxZoom={1.6}
        snapToGrid
        snapGrid={[GRID, GRID]}
        connectionRadius={34}
        selectionMode={SelectionMode.Partial}
        deleteKeyCode={['Backspace', 'Delete']}
        forceColorMode={resolvedTheme === 'light' ? 'light' : 'dark'}
        proOptions={{ hideAttribution: true }}
      >
        <CanvasDotGrid color="var(--key)" gap={GRID * 2} />
        <Whereabouts />
      </ReactFlow>

      <div className={cn(CLUSTER, 'top-2.5 left-2.5')}>
        <CanvasButton
          label={t('flow.undo')}
          disabled={!canUndo}
          onClick={editor.undo}
        >
          <Undo2 />
        </CanvasButton>
        <CanvasButton
          label={t('flow.redo')}
          disabled={!canRedo}
          onClick={editor.redo}
        >
          <Redo2 />
        </CanvasButton>
      </div>

      <div className="absolute top-2.5 right-2.5 flex gap-1.5">
        <div className={cn(CLUSTER, 'static')}>
          <CanvasButton
            label={t('flow.tidy')}
            disabled={steps.length < 2}
            onClick={() => {
              editor.tidy()
              setTimeout(
                () =>
                  void flow.fitView({
                    ...FIT,
                    duration: prefersReducedMotion() ? 0 : 260,
                  }),
                40,
              )
            }}
          >
            <WandSparkles />
          </CanvasButton>
          <CanvasButton
            label={t('flow.zoomOut')}
            onClick={() => void flow.zoomOut({ duration: 160 })}
          >
            <Minus />
          </CanvasButton>
          <CanvasButton
            label={t('flow.zoomIn')}
            onClick={() => void flow.zoomIn({ duration: 160 })}
          >
            <Plus />
          </CanvasButton>
          <CanvasButton
            label={t('flow.fit')}
            onClick={() => void flow.fitView({ ...FIT, duration: 260 })}
          >
            <Maximize />
          </CanvasButton>
        </div>
        {children}
      </div>

      <FlowPalette items={palette} onAdd={add} />

      <DropdownMenu
        open={menu !== null}
        onOpenChange={(open) => !open && setMenu(null)}
      >
        <DropdownMenuContent
          align="start"
          sideOffset={2}
          anchor={
            menu
              ? {
                  getBoundingClientRect: () =>
                    new DOMRect(menu.x, menu.y, 0, 0),
                }
              : undefined
          }
        >
          <DropdownMenuItem
            variant="destructive"
            disabled={menu?.kind === 'step' && (!menuStep || isFixed(menuStep))}
            onClick={() => {
              if (!menu) return
              if (menu.kind === 'step') editor.remove([menu.id], [])
              else editor.remove([], [menu.id])
            }}
          >
            <Trash2 className="size-3.5" />
            {menu?.kind === 'wire'
              ? t('flow.deleteConnection')
              : t('flow.deleteStep')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

const CLUSTER = 'absolute z-10 flex gap-[3px] rounded-[11px] bg-float p-[3px]'

function CanvasButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[30px] w-8 cursor-pointer items-center justify-center rounded-lg outline-hidden transition-colors hover:bg-key focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:text-muted-foreground/45 disabled:hover:bg-transparent [&_svg]:size-4 [&_svg]:stroke-[2.25]"
    >
      {children}
    </button>
  )
}

/** The small map, only while part of the flow is off the canvas. */
function Whereabouts() {
  const { steps } = useFlowState()
  const away = useViewportStore(({ transform: [x, y, zoom], width, height }) =>
    steps.some((step) => {
      const left = step.position.x * zoom + x
      const top = step.position.y * zoom + y
      return (
        left < -20 ||
        top < -20 ||
        left + STEP_WIDTH * zoom > width + 20 ||
        top + 100 * zoom > height
      )
    }),
  )
  if (!away) return null
  return (
    <MiniMap
      pannable
      zoomable
      position="bottom-right"
      nodeBorderRadius={18}
      className="mb-20! overflow-hidden rounded-xl"
      style={{ width: 168, height: 112 }}
    />
  )
}
