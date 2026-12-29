// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A closer look at something a report names. The card of a computer, from the
 * bottom of the screen: a thumb cannot rest on a word, so it taps it, and
 * what a letter does there is a button here.
 */
import { Star } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { cn } from '@pairlens/ui/lib/utils'
import { BigButton, IconButton } from '../../primitives/phone-kit'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { ReactNode } from 'react'

import type { AskInstrument } from '@/lib/research/ask'
import type { ResearchShell } from '@/components/research-page/shell'
import { countName } from '@/components/research-page/names/count'
import { NameCard } from '@/components/research-page/names/name-card'
import { useWatchKey } from '@/hooks/use-watch-key'

const KEY = 'bg-[color-mix(in_oklab,var(--foreground)_13%,var(--float))]'

export function useNameSheet(shell: ResearchShell): {
  shell: ResearchShell
  sheet: ReactNode
} {
  const [one, setOne] = useState<AskInstrument | null>(null)
  const [open, setOpen] = useState(false)
  const lookAt = useCallback((next: AskInstrument) => {
    setOne(next)
    setOpen(true)
  }, [])
  return {
    shell: useMemo(() => ({ ...shell, lookAt }), [shell, lookAt]),
    // What is on it stays until it has gone down.
    sheet: one && (
      <NameSheet
        one={one}
        onChart={() => {
          setOpen(false)
          countName('chart', one.ref.cls)
          shell.openChart(one.ref)
        }}
        onOpenChange={setOpen}
        open={open}
      />
    ),
  }
}

function NameSheet({
  one,
  onChart,
  onOpenChange,
  open,
}: {
  one: AskInstrument
  onChart: () => void
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const { t } = useTranslation()
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        aria-describedby={undefined}
        className="top-auto bottom-[max(12px,env(safe-area-inset-bottom))] max-h-[calc(100%-72px)] w-[calc(100%-20px)] max-w-[460px]! translate-y-0 grid-rows-[minmax(0,1fr)_auto] gap-0 rounded-[28px] p-4 duration-300 ease-arrive data-closed:slide-out-to-bottom-8 data-closed:zoom-out-100 data-open:slide-in-from-bottom-16 data-open:zoom-in-100 motion-reduce:animate-none"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">{one.name}</DialogTitle>
        <div className="peek min-h-0 overflow-y-auto overscroll-contain [--peek-type:14px]! [&>footer]:hidden">
          <NameCard one={one} />
        </div>
        <div className="mt-4 grid grid-cols-[56px_1fr] gap-2">
          <Watch target={one.ref} />
          <BigButton onClick={onChart} tone="solid">
            {t('researchPage.block.openChart')}
          </BigButton>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Watch({ target }: { target: InstrumentRef }) {
  const { t } = useTranslation()
  const { toggle, watched } = useWatchKey(target)
  return (
    <IconButton
      aria-pressed={watched}
      className={cn(
        'size-14 rounded-2xl',
        KEY,
        watched && 'text-caution [&>svg]:fill-current',
      )}
      icon={Star}
      label={t(watched ? 'movers.preview.watching' : 'movers.preview.watch')}
      onClick={(event) => toggle(event.currentTarget)}
    />
  )
}
