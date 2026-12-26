// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What letting go will do, as a small film: the panel that was there gives
 * way while the new one comes in.
 *
 * Each kind of move has its own colour, and the same picture in the same
 * colour says what happened once it is done. Mount it again to play it again.
 */
import { cn } from '@pairlens/ui/lib/utils'
import type { ReactNode } from 'react'
import type { MoveKind } from '@/lib/layout/moves'

/** `home`: back to where it was. */
export type PlaceKind = MoveKind | 'home'

export const MOVE_COLOR: Record<PlaceKind, string> = {
  home: 'var(--solid)',
  tab: 'var(--field-cyan)',
  top: 'var(--field-gold)',
  bottom: 'var(--field-magenta)',
  column: 'var(--field-orange)',
}

const was = {
  className: 'was',
  rx: 5,
  stroke: 'currentColor',
  strokeWidth: 8,
}
const is = { className: 'is', rx: 9, fill: 'currentColor' }

const PICTURE: Record<PlaceKind, ReactNode> = {
  home: (
    <g className="turn" stroke="currentColor" strokeWidth={8}>
      <path pathLength={1} d="M52 50V38A16 16 0 0 0 36 22H12" />
      <path pathLength={1} d="M24 8 10 22l14 14" />
    </g>
  ),
  tab: (
    <>
      <rect x={6} y={26} width={52} height={32} {...was} />
      <rect
        className="name"
        x={4}
        y={7}
        width={20}
        height={8}
        rx={4}
        fill="currentColor"
      />
      <path
        className="is"
        d="M33 29V9a7 7 0 0 1 7-7h15a7 7 0 0 1 7 7v24h-7v-4Z"
        fill="currentColor"
      />
    </>
  ),
  top: (
    <>
      <rect x={6} y={39} width={52} height={19} {...was} />
      <rect x={2} y={2} width={60} height={27} {...is} />
    </>
  ),
  bottom: (
    <>
      <rect x={6} y={6} width={52} height={19} {...was} />
      <rect x={2} y={35} width={60} height={27} {...is} />
    </>
  ),
  column: (
    <>
      <rect x={6} y={6} width={19} height={52} {...was} />
      <rect x={35} y={2} width={27} height={60} {...is} />
    </>
  ),
}

export function MovePicture({
  kind,
  className,
}: {
  kind: PlaceKind
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      data-kind={kind}
      className={cn('move-picture', className)}
    >
      {PICTURE[kind]}
    </svg>
  )
}

/** The same, for the messages, which take a component. */
const icon = (kind: MoveKind) =>
  function MoveIcon({ className }: { className?: string }) {
    return <MovePicture kind={kind} className={className} />
  }

export const MOVE_ICON = {
  tab: icon('tab'),
  top: icon('top'),
  bottom: icon('bottom'),
  column: icon('column'),
} satisfies Record<MoveKind, unknown>
