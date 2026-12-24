// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Your own columns, still empty, while the connectors start.
 *
 * They stand exactly where the board will put them, so what arrives a moment
 * later is content and not another page. They hold back for a blink first: a
 * start that takes no time should show no waiting.
 */
import { useState } from 'react'

import type { WorkspaceConfig } from '@/lib/layout/types'
import { HEADER_BAR } from '@/components/chrome/header-chrome'
import { PAGE_FRAME, PAGE_GROUND } from '@/components/chrome/page-chrome'
import { loadLayout } from '@/lib/layout/persistence'

export function BoardGhost({
  workspace,
}: {
  /** Whose board it is. Without one, one wide column. */
  workspace?: Pick<
    WorkspaceConfig,
    'storageKey' | 'defaultPreset' | 'widePreset'
  >
}) {
  const [columns] = useState(() =>
    workspace
      ? loadLayout(workspace).columns.map(({ id, widthPercent }) => ({
          id,
          widthPercent,
        }))
      : [{ id: 'one', widthPercent: 100 }],
  )
  return (
    <main aria-busy className={PAGE_FRAME}>
      <div className={HEADER_BAR} />
      <div className={PAGE_GROUND}>
        {columns.map((column, i) => (
          <div
            className="min-w-0 rounded-board bg-card opacity-100 transition-opacity duration-300 ease-out starting:opacity-0"
            key={column.id}
            style={{
              flex: `${column.widthPercent} 1 0`,
              transitionDelay: `${180 + i * 60}ms`,
            }}
          />
        ))}
      </div>
    </main>
  )
}
