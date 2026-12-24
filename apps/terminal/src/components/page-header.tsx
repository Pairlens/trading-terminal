// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Kbd } from '@pairlens/ui/components/ui/kbd'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type { ReactNode } from 'react'

import {
  HEADER_ACTIONS,
  HEADER_BAR,
  HEADER_CHIP_MUTED,
} from '@/components/chrome/header-chrome'
import { FullscreenToggleButton } from '@/components/fullscreen-toggle'
import { useOmniSearch } from '@/components/omni-search/omni-search-provider'
import { useKeybindingLabel } from '@/hooks/use-keybindings'

type PageHeaderProps = {
  /** Left-aligned content (title, pair info, etc.) */
  children: ReactNode
  /** Optional right-aligned content rendered before the search button */
  actions?: ReactNode
}

export function PageHeader({ children, actions }: PageHeaderProps) {
  const { t } = useTranslation()
  const { open } = useOmniSearch()
  const searchShortcut = useKeybindingLabel('general.commandPalette')

  return (
    <header className={HEADER_BAR}>
      {children}
      <div className="min-w-0 flex-1" />
      {actions}
      <div className={HEADER_ACTIONS}>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                data-search-button=""
                onClick={open}
                aria-label={t('search.placeholder')}
                className={HEADER_CHIP_MUTED}
              />
            }
          >
            <Search className="size-[15px]" />
            {/* The word goes before the keys do: everyone who uses the search
                uses the chord, and the bar has instruments to show. */}
            <span className="max-xl:hidden">{t('search.short')}</span>
            {searchShortcut ? (
              <span className="contents max-lg:hidden">
                <Kbd>{searchShortcut}</Kbd>
              </span>
            ) : null}
          </TooltipTrigger>
          <TooltipContent>{t('search.placeholder')}</TooltipContent>
        </Tooltip>
        <FullscreenToggleButton />
      </div>
    </header>
  )
}
