// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Right click on a panel's name. What dragging does, for people who would
 * rather say it, and the workspace variables a panel can follow.
 */
import { Columns3, Link2, Rows2, Unlink, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@pairlens/ui/components/ui/context-menu'
import type { ReactElement, ReactNode } from 'react'
import type { DropTarget } from '@/lib/layout/moves'
import type { LayoutCell, PaneInstance } from '@/lib/layout/types'
import { findPane, isPlace } from '@/lib/layout/moves'
import { layoutId } from '@/lib/layout/utils'
import { useLayout } from '@/lib/layout/context'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import {
  useHasWorkspaceVariables,
  useWorkspaceVariables,
} from '@/lib/layout/workspace-variables-context'

type PaneMenuProps = {
  pane: PaneInstance
  /** Without one, off the board, there is no menu. */
  cell: LayoutCell | null
  /** What you right click. */
  render: ReactElement
  /** Right clicking a tab behind the others brings it forward first. */
  onOpen?: () => void
  children?: ReactNode
}

export function PaneMenu({
  pane,
  cell,
  render,
  onOpen,
  children,
}: PaneMenuProps) {
  return (
    <ContextMenu disabled={!cell} onOpenChange={(open) => open && onOpen?.()}>
      <ContextMenuTrigger render={render}>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {cell && <PaneMenuItems pane={pane} cell={cell} />}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Its own component, so nothing in it runs until the menu is open. */
function PaneMenuItems({
  pane,
  cell,
}: {
  pane: PaneInstance
  cell: LayoutCell
}) {
  const { t } = useTranslation()
  const { layout, dispatch, movePanes } = useLayout()
  const requires = usePaneRegistry().getDefinition(pane.type)?.requires ?? []
  const hasVariables = useHasWorkspaceVariables()
  const tabbed = cell.panes.length > 1
  const needsPair = requires.includes('workspace:active-pair')
  const needsWallet = requires.includes('workspace:active-wallet')

  const columnId = findPane(layout, pane.id)?.column.id ?? ''
  const popOut = (zone: 'right' | 'bottom') => {
    const target: DropTarget = { zone, cellId: cell.id, columnId }
    return isPlace(layout, [pane.id], target)
      ? () =>
          movePanes({
            panes: [pane],
            lead: pane.id,
            target,
            ids: { cellId: layoutId(), columnId: layoutId() },
          })
      : null
  }
  const toColumn = popOut('right')
  const below = tabbed ? popOut('bottom') : null

  return (
    <>
      {toColumn && (
        <ContextMenuItem onClick={toColumn}>
          <Columns3 className="size-3.5" />
          {t('layout.pane.popOutToColumn')}
        </ContextMenuItem>
      )}
      {below && (
        <ContextMenuItem onClick={below}>
          <Rows2 className="size-3.5" />
          {t('layout.pane.popOutBelow')}
        </ContextMenuItem>
      )}

      {hasVariables && needsPair && (
        <BindTo
          pane={pane}
          slot="active-pair"
          type="pair"
          label={t('layout.pane.bindPairToVariable')}
        />
      )}
      {hasVariables && needsWallet && (
        <BindTo
          pane={pane}
          slot="active-wallet"
          type="wallet"
          label={t('layout.pane.bindWalletToVariable')}
        />
      )}
      {hasVariables && needsPair && (
        <BindTo
          pane={pane}
          slot="active-timeframe"
          type="timeframe"
          label={t('layout.pane.bindTimeframeToVariable')}
        />
      )}
      {needsPair && Boolean(pane.overrides?.['active-pair']) && (
        <ContextMenuItem
          onClick={() =>
            dispatch({
              type: 'CLEAR_PANE_OVERRIDE',
              paneId: pane.id,
              slot: 'active-pair',
            })
          }
        >
          <Unlink className="size-3.5" />
          {t('layout.pane.clearPairOverride')}
        </ContextMenuItem>
      )}

      <ContextMenuSeparator />
      <ContextMenuItem
        variant="destructive"
        onClick={() => dispatch({ type: 'REMOVE_PANE', paneId: pane.id })}
      >
        <X className="size-3.5" />
        {t(tabbed ? 'layout.pane.closeTab' : 'layout.pane.closePane')}
      </ContextMenuItem>
    </>
  )
}

/** The workspace variables one slot of a pane can follow. */
function BindTo({
  pane,
  slot,
  type,
  label,
}: {
  pane: PaneInstance
  slot: string
  type: string
  label: string
}) {
  const { t } = useTranslation()
  const { dispatch } = useLayout()
  const { variables } = useWorkspaceVariables()
  const choices = variables.filter((variable) => variable.type === type)
  const current = pane.bindings?.[slot]
  if (choices.length === 0) return null

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Link2 className="size-3.5" />
        {label}
      </ContextMenuSubTrigger>
      <ContextMenuSubContent>
        {choices.map((variable) => (
          <ContextMenuItem
            key={variable.name}
            onClick={() =>
              dispatch({
                type: 'SET_PANE_BINDING',
                paneId: pane.id,
                slot,
                variableName: variable.name,
              })
            }
          >
            <span className="text-xs">{variable.label}</span>
            <span className="ml-2 font-mono text-[11px] text-muted-foreground">
              {variable.name}
            </span>
            {current === variable.name && (
              <span className="ml-auto text-[11px] text-muted-foreground">
                {t('common.active')}
              </span>
            )}
          </ContextMenuItem>
        ))}
        {current && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() =>
                dispatch({ type: 'CLEAR_PANE_BINDING', paneId: pane.id, slot })
              }
            >
              <Unlink className="size-3.5" />
              {t('layout.pane.unbind')}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}
