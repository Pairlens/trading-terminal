// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who made a desk. Pairlens is its own mark in a square with the tick next to
 * it. A person is their letter in a circle, in a colour that belongs to the
 * name: the store never sends anybody's picture to anybody else.
 */
import { BadgeCheck, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { WorkspaceTemplate } from '@/lib/workspace-store/types'

const CIRCLES = [
  'bg-field-cyan',
  'bg-field-gold',
  'bg-field-green',
  'bg-field-orange',
  'bg-field-magenta',
  'bg-field-iris',
]

/** The letter somebody goes by, and their colour. */
export function NameCircle({
  name,
  className,
}: {
  name: string
  className?: string
}) {
  const trimmed = name.trim()
  const letter = [...trimmed][0]
  const sum = [...trimmed].reduce((all, c) => all + (c.codePointAt(0) ?? 0), 0)
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full font-display text-[13px] leading-none font-bold uppercase',
        letter
          ? cn('text-ink', CIRCLES[sum % CIRCLES.length])
          : 'bg-raised text-muted-foreground',
        className,
      )}
    >
      {letter ?? <User className="size-[58%]" strokeWidth={2} />}
    </span>
  )
}

/** The app's own mark, for desks Pairlens made. */
function PairlensMark() {
  return (
    <img
      src="/logo192.png"
      alt=""
      width={24}
      height={24}
      className="size-6 shrink-0 rounded-[7px]"
    />
  )
}

export function DeskMaker({
  template,
  className,
}: {
  template: Pick<WorkspaceTemplate, 'author' | 'origin'>
  className?: string
}) {
  const { t } = useTranslation()
  const official =
    template.origin !== 'community' && template.author === 'Pairlens'
  return (
    <span
      className={cn(
        'flex min-w-0 items-center gap-2 text-[13px] font-medium text-muted-foreground',
        className,
      )}
    >
      {official ? <PairlensMark /> : <NameCircle name={template.author} />}
      {official ? (
        <>
          <span className="font-semibold text-foreground">Pairlens</span>
          <BadgeCheck
            className="-ml-1 size-[18px] shrink-0 fill-field-iris stroke-ink"
            aria-label={t('workspaceStore.official')}
          />
        </>
      ) : (
        <span className="truncate" title={template.author}>
          {t('workspaceStore.community.by', { author: template.author })}
        </span>
      )}
    </span>
  )
}
