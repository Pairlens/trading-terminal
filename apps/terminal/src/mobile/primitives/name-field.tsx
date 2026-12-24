// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A name you can change, with its Save beside it. Lights up once it can save. */
import { useId } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { BigButton } from './phone-kit'
import type { ComponentProps } from 'react'

export function NameField({
  label,
  value,
  onChange,
  onSave,
  canSave,
  saving = false,
  className,
  ...input
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onSave: () => void
  canSave: boolean
  saving?: boolean
} & Omit<ComponentProps<'input'>, 'onChange' | 'value' | 'id'>) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <form
      className={cn('grid grid-cols-[minmax(0,1fr)_auto] gap-2', className)}
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSave) return
        // The keyboard goes, so what the save says can be read.
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
        onSave()
      }}
    >
      <label
        className="col-span-2 -mb-0.5 text-sm font-medium text-quiet"
        htmlFor={id}
      >
        {label}
      </label>
      <input
        autoComplete="off"
        // 17px: under 16 iOS zooms the whole shell in and never back out.
        className="h-14 min-w-0 rounded-2xl bg-well px-4 text-[17px] font-medium outline-none placeholder:text-quiet focus-visible:ring-2 focus-visible:ring-ring"
        enterKeyHint="done"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
        {...input}
      />
      <BigButton
        className={cn('w-auto', !canSave && 'bg-raised')}
        disabled={!canSave}
        tone={canSave ? 'primary' : 'well'}
        type="submit"
      >
        {saving ? (
          <Loader2 aria-hidden className="size-5 animate-spin" />
        ) : null}
        {t('common.save')}
      </BigButton>
    </form>
  )
}
