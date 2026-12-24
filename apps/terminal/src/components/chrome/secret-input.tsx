// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { Eye, EyeClosed } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Input } from '@pairlens/ui/components/ui/input'

import type { ComponentProps } from 'react'

/** The size of a field in a form of its own. */
export const FIELD = 'h-11 rounded-xl px-3.5 text-[15px] md:text-[15px]'

/**
 * A key, a password, a passphrase: hidden, with an eye that shows it.
 *
 * It always starts hidden. Somebody may be sharing their screen. While it is
 * disabled, which is while it is being saved, it is hidden again.
 */
export function SecretInput({
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type'>) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  const open = shown && !props.disabled
  const Icon = open ? Eye : EyeClosed

  return (
    <div className="relative">
      <Input
        autoComplete="off"
        spellCheck={false}
        {...props}
        data-secret=""
        type={open ? 'text' : 'password'}
        className={cn(FIELD, 'pr-12', open && 'font-mono', className)}
      />
      <button
        type="button"
        onClick={() => setShown((was) => !was)}
        aria-pressed={open}
        aria-label={t(open ? 'common.hideSecret' : 'common.showSecret')}
        className="absolute inset-y-0 right-1 flex w-10 cursor-pointer items-center justify-center rounded-chip text-muted-foreground transition-colors outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="size-[18px]" aria-hidden />
      </button>
    </div>
  )
}
