// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One pane of the example desks. The page that shows one imports
// src/styles/desk.css.
import { GripIcon } from '@pairlens/design-system'
import { cx } from '@pairlens/design-system/classes'
import type { ReactNode } from 'react'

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
  return (
    <div className={cx('desk-pane', className)}>
      <div className="desk-pane-head">
        <span>{title}</span>
        {note != null && <span className="desk-pane-note">{note}</span>}
        <GripIcon className="desk-pane-grip" size={10} />
      </div>
      {children}
    </div>
  )
}
