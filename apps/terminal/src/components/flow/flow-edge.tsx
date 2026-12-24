// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A wire between two steps. Point at it and it offers to be taken out. */
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath } from '@xyflow/react'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { useFlowActions } from './flow-editor'
import type { Edge, EdgeProps } from '@xyflow/react'

/** `circle`: part of a loop, which can never run. */
export type FlowWire = Edge<{ circle?: boolean }, 'wire'>

export function FlowEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  selected,
  data,
}: EdgeProps<FlowWire>) {
  const { t } = useTranslation()
  const { remove } = useFlowActions()
  const [over, setOver] = useState(false)
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [path, x, y] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 16,
    offset: 22,
  })
  // The way from the wire to its button leads over open canvas.
  const enter = () => {
    clearTimeout(leaving.current)
    setOver(true)
  }
  const leave = () => {
    clearTimeout(leaving.current)
    leaving.current = setTimeout(() => setOver(false), 160)
  }
  const circle = data?.circle

  return (
    <>
      <g onPointerEnter={enter} onPointerLeave={leave}>
        <BaseEdge
          path={path}
          interactionWidth={26}
          style={circle ? { stroke: 'var(--down-fill)' } : undefined}
        />
      </g>
      <EdgeLabelRenderer>
        <div
          onPointerEnter={enter}
          onPointerLeave={leave}
          className="nodrag nopan absolute z-10 flex items-center gap-1"
          style={{
            transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
            pointerEvents: 'all',
          }}
        >
          {circle ? (
            <span className="rounded-md bg-down-fill px-2 py-1 text-xs font-semibold text-money-ink">
              {t('flow.circle')}
            </span>
          ) : null}
          <button
            type="button"
            aria-label={t('flow.deleteConnection')}
            title={t('flow.deleteConnection')}
            tabIndex={over || selected ? 0 : -1}
            onClick={() => remove([], [id])}
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-[9px] bg-foreground text-background transition-[opacity,scale] duration-150 ease-settle outline-hidden focus-visible:ring-3 focus-visible:ring-ring',
              over || selected
                ? 'scale-100 opacity-100'
                : 'pointer-events-none scale-50 opacity-0',
            )}
          >
            <X className="size-4" strokeWidth={2.75} />
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  )
}
