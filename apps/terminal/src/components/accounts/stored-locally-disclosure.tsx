// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the keys are, in one line, with the whole story behind it.
 *
 * The story depends on the platform because the mechanism does: a browser has
 * no OS keychain, and saying that a key went into one when it went into the
 * vault would be the one claim on the screen that is not true.
 */
import { useId, useState } from 'react'
import { ChevronDown, Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { isStandalone } from '@/lib/platform'

export function StoredLocallyDisclosure({ className }: { className?: string }) {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)

  const detail = t(
    isStandalone
      ? 'accounts.storedSecurelyDetail'
      : 'accounts.storedSecurelyDetailBrowser',
  )
  const promise = t('accounts.storedSecurelyNever')
  const at = detail.indexOf(promise)

  return (
    <div className={cn('text-sm text-quiet', className)}>
      <button
        aria-controls={id}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2.5 text-left outline-hidden focus-visible:text-foreground"
        onClick={() => setOpen((was) => !was)}
        type="button"
      >
        <Lock aria-hidden className="size-[17px] shrink-0" />
        <span className="min-w-0 flex-1">{t('accounts.storedSecurely')}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 shrink-0 transition-transform duration-250 ease-settle motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-250 ease-settle motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0',
        )}
        id={id}
        inert={!open}
      >
        <p className="overflow-hidden leading-[1.45] text-pretty">
          {at < 0 ? (
            detail
          ) : (
            <>
              {detail.slice(0, at)}
              <b className="font-semibold text-foreground">{promise}</b>
              {detail.slice(at + promise.length)}
            </>
          )}
          <span aria-hidden className="block h-1.5" />
        </p>
      </div>
    </div>
  )
}
