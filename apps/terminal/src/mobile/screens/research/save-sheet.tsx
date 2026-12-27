// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Taking a report along, from the bottom of the screen. */
import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { BigButton, IconButton } from '../../primitives/phone-kit'
import type { ResearchEntry } from '@/stores/research-store'
import { useSaveChoices } from '@/components/research-page/save-choices'
import { readyToSave } from '@/components/research-page/use-save'

export function SaveSheet({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const choices = useSaveChoices(entry)
  return (
    <>
      <IconButton
        icon={Download}
        label={t('researchPage.save.save')}
        onClick={() => {
          readyToSave()
          setOpen(true)
        }}
      />
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent
          className="top-auto bottom-[max(12px,env(safe-area-inset-bottom))] w-[calc(100%-20px)] max-w-[460px]! translate-y-0 gap-0 rounded-[28px] px-5 pt-6 pb-5 duration-300 ease-arrive data-closed:slide-out-to-bottom-8 data-closed:zoom-out-100 data-open:slide-in-from-bottom-16 data-open:zoom-in-100 motion-reduce:animate-none"
          showCloseButton={false}
        >
          <DialogTitle className="font-display text-[38px] leading-[0.95] font-bold tracking-[-0.06em]">
            {t('researchPage.save.save')}
          </DialogTitle>
          <ul className="mt-3 mb-4 grid">
            {choices.map(({ as, icon: Icon, run }) => (
              <li
                className="border-b border-[var(--pane-rule)] last:border-b-0"
                key={as}
              >
                <button
                  className="flex w-full items-center gap-4 py-3.5 text-left"
                  onClick={() => {
                    setOpen(false)
                    run()
                  }}
                  type="button"
                >
                  <Icon aria-hidden className="size-6 shrink-0" />
                  <span className="min-w-0">
                    <b className="block font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.03em]">
                      {t(`researchPage.save.${as}`)}
                    </b>
                    <small className="mt-0.5 block text-[14px] leading-[1.35] text-quiet">
                      {t(`researchPage.save.${as}Note`)}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <BigButton
            className="bg-[color-mix(in_oklab,var(--foreground)_13%,var(--float))]"
            onClick={() => setOpen(false)}
          >
            {t('common.cancel')}
          </BigButton>
        </DialogContent>
      </Dialog>
    </>
  )
}
