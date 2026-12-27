// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Taking a report along, from the top bar. */
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import type { ResearchEntry } from '@/stores/research-store'
import { HEADER_CHIP } from '@/components/chrome/header-chrome'
import { useSaveChoices } from '@/components/research-page/save-choices'
import { readyToSave } from '@/components/research-page/use-save'

export function SaveMenu({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const choices = useSaveChoices(entry)
  return (
    <DropdownMenu onOpenChange={(open) => open && readyToSave()}>
      <DropdownMenuTrigger
        render={<button type="button" className={HEADER_CHIP} />}
      >
        <Download className="size-4" strokeWidth={1.75} aria-hidden />
        {t('researchPage.save.save')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[290px]">
        {choices.map(({ as, icon: Icon, run }) => (
          <DropdownMenuItem
            key={as}
            className="items-start gap-3 py-2"
            onClick={run}
          >
            <Icon className="mt-0.5 size-[18px]" strokeWidth={1.9} />
            <span className="grid gap-0.5">
              <b className="font-semibold">{t(`researchPage.save.${as}`)}</b>
              <small className="text-[12.5px] leading-snug text-quiet">
                {t(`researchPage.save.${as}Note`)}
              </small>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
