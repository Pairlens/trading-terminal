// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo, useRef, useState } from 'react'
import { Columns3, Grid3X3, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import { AddPanel } from './add-panel'
import { GridConfirmDialog } from './grid-confirm-dialog'
import { GridPicker } from './grid-picker'
import type { GridPlacement } from './grid-confirm-dialog'
import type { ShortcutDefinition } from '@/hooks/use-keyboard-shortcuts'
import { HEADER_CHIP } from '@/components/chrome/header-chrome'
import { useLayout } from '@/lib/layout/context'
import { useWorkspace } from '@/lib/layout/workspace-context'
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts'
import { useKeybindingLabel } from '@/hooks/use-keybindings'
import { ShortcutHint } from '@/components/shortcut-hints'
import { defaultLayoutOf } from '@/lib/layout/default-layout'
import { createGridLayout, mergeGridIntoLayout } from '@/lib/layout/presets'

const FOOT =
  'flex h-9 flex-1 items-center justify-center gap-2 rounded-chip text-[13px] font-medium text-muted-foreground transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden aria-expanded:bg-raised aria-expanded:text-foreground'

/**
 * Everything that acts on the panes of the *current* layout: a list to add one
 * from, a grid to lay them out on, and the way back to the arrangement this
 * board came with. Workspaces (presets, screen sizes, the store) live next door
 * in `LayoutToolbar`; these used to be buried in that same menu, where "add a
 * pane" read like a workspace operation.
 */
export function PanesToolbar() {
  const { t } = useTranslation()
  const { layout, dispatch, addPane } = useLayout()
  const workspace = useWorkspace()
  const [open, setOpen] = useState(false)
  const [gridOpen, setGridOpen] = useState(false)
  // With a panel in your hand the board has the keys, not the button.
  const took = useRef(false)
  const [pendingGrid, setPendingGrid] = useState<{
    cols: number
    rows: number
  } | null>(null)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)

  const shortcuts = useMemo<Array<ShortcutDefinition>>(
    () => [
      {
        commandId: 'workspace.addPane',
        action: () => {
          took.current = false
          setOpen((prev) => !prev)
        },
      },
    ],
    [],
  )
  useKeyboardShortcuts(shortcuts)
  const shortcut = useKeybindingLabel('workspace.addPane')

  const hasRealPanes = layout.columns.some((col) =>
    col.cells.some((cell) => cell.panes.some((p) => p.type !== 'empty')),
  )

  const handleReset = () => {
    if (hasRealPanes) {
      setResetConfirmOpen(true)
    } else {
      dispatch({
        type: 'APPLY_PRESET',
        layout: structuredClone(defaultLayoutOf(workspace)),
      })
    }
    setOpen(false)
  }

  const confirmReset = () => {
    dispatch({
      type: 'APPLY_PRESET',
      layout: structuredClone(defaultLayoutOf(workspace)),
    })
    setResetConfirmOpen(false)
  }

  const handleGridSelect = (cols: number, rows: number) => {
    if (hasRealPanes) {
      setPendingGrid({ cols, rows })
    } else {
      dispatch({ type: 'APPLY_PRESET', layout: createGridLayout(cols, rows) })
    }
    setOpen(false)
  }

  const handleGridConfirm = (placement: GridPlacement) => {
    if (!pendingGrid) return
    const { cols, rows } = pendingGrid
    if (placement === 'replace') {
      dispatch({ type: 'APPLY_PRESET', layout: createGridLayout(cols, rows) })
    } else {
      dispatch({
        type: 'APPLY_PRESET',
        layout: mergeGridIntoLayout(layout, cols, rows, placement),
      })
    }
    setPendingGrid(null)
  }

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) took.current = false
          else setGridOpen(false)
        }}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className={HEADER_CHIP}
                    aria-label={t('layout.panes')}
                  />
                }
              />
            }
          >
            <Columns3 className="size-3.5" />
            <span className="max-lg:hidden">{t('layout.panes')}</span>
            <ShortcutHint keys={shortcut} />
          </TooltipTrigger>
          <TooltipContent>
            {t('layout.addPane')}{' '}
            {shortcut ? <Kbd className="ml-1.5">{shortcut}</Kbd> : null}
          </TooltipContent>
        </Tooltip>
        {/* Two cards, not one box: the list, and what you are pointing at. */}
        <PopoverContent
          align="end"
          sideOffset={8}
          finalFocus={() => !took.current}
          className="block max-h-[min(720px,calc(var(--available-height)-10px))] w-auto bg-transparent p-0 shadow-none"
        >
          <AddPanel
            onTake={(type, at, overrides) => {
              setOpen(false)
              took.current = true
              addPane(type, { at: at ?? undefined, overrides })
            }}
            onDrag={(type, at, overrides) => {
              setOpen(false)
              took.current = true
              addPane(type, { at, dragged: true, overrides })
            }}
          >
            {gridOpen && <GridPicker onSelect={handleGridSelect} />}
            <div className="flex gap-1 px-2 pt-1.5">
              <button
                type="button"
                className={FOOT}
                aria-expanded={gridOpen}
                onClick={() => setGridOpen((prev) => !prev)}
              >
                <Grid3X3 className="size-3.5" />
                {t('layout.gridLayout')}
              </button>
              <button type="button" className={FOOT} onClick={handleReset}>
                <RotateCcw className="size-3.5" />
                {t('layout.resetToDefault')}
              </button>
            </div>
          </AddPanel>
        </PopoverContent>
      </Popover>

      <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('layout.resetConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('layout.resetConfirmDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmReset}
            >
              {t('layout.resetToDefault')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {pendingGrid && (
        <GridConfirmDialog
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setPendingGrid(null)
          }}
          cols={pendingGrid.cols}
          rows={pendingGrid.rows}
          onConfirm={handleGridConfirm}
        />
      )}
    </>
  )
}
