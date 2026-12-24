// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'
import { MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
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
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Input } from '@pairlens/ui/components/ui/input'

import type { ReactNode } from 'react'
import type { IndicatorFile } from '@/stores/indicator-scripts-store'
import {
  ENTRY_FILE,
  isValidModulePath,
  normalizeModulePath,
} from '@/stores/indicator-scripts-store'
import { HEADER_ICON } from '@/components/chrome/header-chrome'

type FileTabsProps = {
  files: Array<IndicatorFile>
  activePath: string
  /** Paths with unsaved editor changes — marked with a dot. */
  dirtyPaths: ReadonlySet<string>
  onSelect: (path: string) => void
  onAdd: (path: string) => void
  onRename: (from: string, to: string) => void
  onDelete: (path: string) => void
  /** The editor's own tools, at the end of the row. */
  children?: ReactNode
}

/**
 * Tab strip for one indicator's Python files. `main.py` is the entry module
 * (it defines meta + compute) and is fixed; every other file is a helper the
 * entry imports by name, so it can be added, renamed and deleted freely.
 */
export function FileTabs({
  files,
  activePath,
  dirtyPaths,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  children,
}: FileTabsProps) {
  const { t } = useTranslation()
  const [addOpen, setAddOpen] = useState(false)
  const [renamePath, setRenamePath] = useState<string | null>(null)
  const [deletePath, setDeletePath] = useState<string | null>(null)

  const taken = new Set(files.map((f) => f.path))

  return (
    <div
      data-lit-head=""
      className="flex h-[46px] shrink-0 items-center gap-0.5 px-2"
    >
      <div
        role="tablist"
        aria-label={t('indicatorsPage.files')}
        className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
      >
        {files.map((file) => {
          const active = file.path === activePath
          const isEntry = file.path === ENTRY_FILE
          return (
            <div
              key={file.path}
              className={cn(
                'group flex h-8 shrink-0 items-center rounded-chip transition-colors',
                active
                  ? 'bg-raised text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={isEntry ? t('indicatorsPage.entryFileHint') : undefined}
                className={cn(
                  'flex h-8 cursor-pointer items-center gap-2 rounded-chip pl-3 font-mono text-[12.5px] font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isEntry ? 'pr-3' : 'pr-1',
                )}
                onClick={() => onSelect(file.path)}
              >
                {file.path}
                {dirtyPaths.has(file.path) ? (
                  <span
                    role="img"
                    aria-label={t('indicatorsPage.unsaved')}
                    title={t('indicatorsPage.unsaved')}
                    className="size-[7px] rounded-full bg-(--section-indicators)"
                  />
                ) : null}
              </button>
              {isEntry ? null : (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        className="mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-0 outline-hidden transition-opacity group-hover:opacity-100 hover:bg-key focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:opacity-100"
                        aria-label={t('indicatorsPage.fileActions', {
                          file: file.path,
                        })}
                      />
                    }
                  >
                    <MoreHorizontal className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onClick={() => setRenamePath(file.path)}>
                      <Pencil className="size-3.5" />
                      {t('indicatorsPage.rename')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDeletePath(file.path)}
                    >
                      <Trash2 className="size-3.5" />
                      {t('indicatorsPage.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          )
        })}
      </div>

      <button
        type="button"
        className={cn(HEADER_ICON, 'hover:bg-raised')}
        onClick={() => setAddOpen(true)}
        aria-label={t('indicatorsPage.newFile')}
        title={t('indicatorsPage.newFile')}
      >
        <Plus className="size-[17px]" />
      </button>
      <span className="flex-1" />
      {children}

      <FilePathDialog
        open={addOpen}
        title={t('indicatorsPage.newFileTitle')}
        description={t('indicatorsPage.newFileDescription')}
        confirmLabel={t('indicatorsPage.createFile')}
        initialValue=""
        taken={taken}
        onCancel={() => setAddOpen(false)}
        onConfirm={(path) => {
          onAdd(path)
          setAddOpen(false)
          onSelect(path)
        }}
      />

      <FilePathDialog
        open={renamePath !== null}
        title={t('indicatorsPage.renameFileTitle')}
        description={t('indicatorsPage.newFileDescription')}
        confirmLabel={t('indicatorsPage.rename')}
        initialValue={renamePath ?? ''}
        taken={taken}
        allowValue={renamePath ?? undefined}
        onCancel={() => setRenamePath(null)}
        onConfirm={(path) => {
          if (renamePath && path !== renamePath) onRename(renamePath, path)
          setRenamePath(null)
          onSelect(path)
        }}
      />

      <AlertDialog
        open={deletePath !== null}
        onOpenChange={(open) => !open && setDeletePath(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('indicatorsPage.deleteFileTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('indicatorsPage.deleteFileDescription', {
                file: deletePath ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('indicatorsPage.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletePath) {
                  onDelete(deletePath)
                  if (activePath === deletePath) onSelect(ENTRY_FILE)
                }
                setDeletePath(null)
              }}
            >
              {t('indicatorsPage.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

type FilePathDialogProps = {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  initialValue: string
  taken: ReadonlySet<string>
  /** The path being renamed — allowed to stay itself. */
  allowValue?: string
  onCancel: () => void
  onConfirm: (path: string) => void
}

/** Name prompt shared by "new file" and "rename file", with live validation. */
function FilePathDialog({
  open,
  title,
  description,
  confirmLabel,
  initialValue,
  taken,
  allowValue,
  onCancel,
  onConfirm,
}: FilePathDialogProps) {
  const { t } = useTranslation()
  const [value, setValue] = useState(initialValue)

  useEffect(() => {
    if (open) setValue(initialValue)
  }, [open, initialValue])

  const path = normalizeModulePath(value)
  const collides = path !== allowValue && taken.has(path)
  const error =
    value.trim().length === 0
      ? null
      : collides
        ? t('indicatorsPage.fileExists')
        : isValidModulePath(path)
          ? null
          : t('indicatorsPage.fileNameInvalid')
  const canConfirm = path.length > 0 && !collides && isValidModulePath(path)

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Input
          className="font-mono"
          placeholder="helpers.py"
          value={value}
          aria-invalid={error !== null}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && canConfirm) onConfirm(path)
          }}
          autoFocus
        />
        {error && <p className="text-[13px] text-down-text">{error}</p>}
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t('indicatorsPage.cancel')}
          </Button>
          <Button
            size="sm"
            disabled={!canConfirm}
            onClick={() => onConfirm(path)}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
