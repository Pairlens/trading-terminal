// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'
import { useTranslation } from 'react-i18next'

import type { BotMode } from '@pairlens/bot-engine/types'

/**
 * Whose money it is. Cream is paper everywhere in the app; green is the colour
 * of the button that spends, so it is the one that means real.
 */
export function ModeTag({
  mode,
  botId,
  className,
}: {
  mode: BotMode
  /** Set on the one in the list: the words you typed to arm it land there. */
  botId?: string
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <span
      data-bot-mode={botId}
      className={cn(
        'inline-flex h-[22px] shrink-0 items-center rounded-[7px] px-2 text-xs leading-none font-semibold',
        mode === 'live'
          ? 'bg-up-fill text-money-ink'
          : 'bg-solid text-solid-foreground',
        className,
      )}
    >
      {mode === 'live' ? t('botsPage.modeLive') : t('botsPage.modePaper')}
    </span>
  )
}
