// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One pane of the example desks. The page that shows one imports
// src/styles/desk.css.
import { GripIcon } from '@pairlens/design-system'
import { cx } from '@pairlens/design-system/classes'
import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { MovingTile } from '@/lib/moving-tiles'

/** Set around a pane that can be moved. The others only show the handle. */
export const MovingPane = createContext<MovingTile | null>(null)

export function Pane({
  title,
  note,
  className,
  children,
}: {
  title: string
  note?: ReactNode
  className?: string
  children: ReactNode
}) {
  const moving = useContext(MovingPane)
  return (
    <div className={cx('desk-pane', className)} {...moving?.cell}>
      <div className="desk-pane-head">
        <span>{title}</span>
        {note != null && <span className="desk-pane-note">{note}</span>}
        {moving ? (
          <button
            type="button"
            className="desk-pane-grip"
            aria-label={moving.label}
            {...moving.grip}
          >
            <GripIcon size={10} />
          </button>
        ) : (
          <GripIcon className="desk-pane-grip" size={10} />
        )}
      </div>
      {children}
    </div>
  )
}
