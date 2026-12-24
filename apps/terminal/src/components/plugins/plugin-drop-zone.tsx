// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { DragEvent, ReactNode } from 'react'

/**
 * A page that takes a plugin's .zip wherever it is let go. While a file hangs
 * over it, a line at the bottom says that this is the place.
 */
export function PluginDropZone({
  onFile,
  className,
  children,
}: {
  onFile: (file: File) => void
  className?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [over, setOver] = useState(false)

  const onDrag = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    setOver(true)
  }

  return (
    <div
      className={cn('relative min-h-full', className)}
      onDragEnter={onDrag}
      onDragOver={onDrag}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOver(false)
        }
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setOver(false)
        const file = [...event.dataTransfer.files].find(({ name }) =>
          name.endsWith('.zip'),
        )
        if (file) onFile(file)
      }}
    >
      {children}
      {over ? (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 bottom-[22px] z-40 flex justify-center"
        >
          <span className="flex h-16 items-center gap-3 rounded-[18px] bg-(--section-plugins) px-6 font-display text-lg font-semibold tracking-[-0.03em] text-ink">
            <Upload className="size-5" />
            {t('pluginStore.dropHere')}
          </span>
        </div>
      ) : null}
    </div>
  )
}
