// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Naming a flow, and taking one away. The same two questions in both builders. */
import { useState } from 'react'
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
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'

export function NameDialog({
  title,
  placeholder,
  action,
  initial = '',
  onName,
  onClose,
}: {
  title: string
  placeholder: string
  action: string
  initial?: string
  onName: (name: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial)
  const wanted = name.trim()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-[24px] p-6 sm:max-w-sm">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!wanted) return
            onName(wanted)
            onClose()
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-[22px]">{title}</DialogTitle>
          </DialogHeader>
          <Input
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-10"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.target.select()}
            autoFocus
          />
          <DialogFooter>
            <Button type="button" size="lg" variant="ghost" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" size="lg" disabled={!wanted}>
              {action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RemoveDialog({
  title,
  description,
  onRemove,
  onClose,
}: {
  title: string
  description: string
  onRemove: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onRemove}>
            {t('common.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Opening another flow while this one has changes nobody saved. */
export function UnsavedDialog({
  name,
  canCommit,
  onCommit,
  onDiscard,
  onStay,
}: {
  name: string
  /** Something in it is wrong, so it cannot be saved as it is. */
  canCommit: boolean
  onCommit: () => void
  onDiscard: () => void
  onStay: () => void
}) {
  const { t } = useTranslation()
  return (
    <AlertDialog open onOpenChange={(open) => !open && onStay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('flow.unsavedTitle', { name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {canCommit ? t('flow.unsavedBody') : t('flow.unsavedInvalid')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('flow.stay')}</AlertDialogCancel>
          <AlertDialogAction
            variant={canCommit ? 'secondary' : 'destructive'}
            onClick={onDiscard}
          >
            {t('flow.discard')}
          </AlertDialogAction>
          {canCommit ? (
            <AlertDialogAction onClick={onCommit}>
              {t('flow.commit')}
            </AlertDialogAction>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
