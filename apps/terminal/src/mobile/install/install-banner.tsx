// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One slim strip at the top of the terminal, on all five tabs, that puts
 * Pairlens on the phone. It is there from the first visit: on an iPhone the app
 * starts empty, so the time to install it is before you connect anything.
 *
 * It takes its own room (`data-banner` on the stage moves everything down, see
 * `install.css`) and never lies over a price or a ticket. It goes when
 * Pairlens runs as an app, or for good when somebody closes it; Settings and
 * search keep the guide.
 */
import { memo, useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useMobileActions } from '../mobile-focus-context'
import { openFrom } from '../lib/open-from'
import { PRESS } from '../primitives/press'
import { AppIcon } from './install-film'
import { askToInstall, useInstallWay } from './install-prompt'
import type { MouseEvent } from 'react'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { track } from '@/lib/analytics-events'

const LEAVE_MS = 200

export function useInstallBanner(): { up: boolean; close: () => void } {
  const way = useInstallWay()
  const [closed, setClosed] = usePersistedState(
    'mobile.installBannerClosed',
    false,
  )
  const close = useCallback(() => {
    if (way) track('install_banner_closed', { way })
    setClosed(true)
  }, [setClosed, way])
  return { up: way !== null && !closed, close }
}

export const InstallBanner = memo(function InstallBanner({
  up,
  onClose,
}: {
  up: boolean
  onClose: () => void
}) {
  const way = useInstallWay()
  const { pushOverlay } = useMobileActions()

  const open = (event: MouseEvent<HTMLElement>) => {
    // The browser's own question is one tap. There is nothing to explain.
    if (way === 'android-prompt') {
      void askToInstall()
      return
    }
    openFrom(event.currentTarget)
    pushOverlay({ kind: 'install', from: 'banner' })
  }

  return <InstallStrip onClose={onClose} onOpen={open} up={up} />
})

/** The strip itself. While the terminal starts it stands there, and waits. */
export function InstallStrip({
  up,
  onOpen,
  onClose,
}: {
  up: boolean
  onOpen?: (event: MouseEvent<HTMLElement>) => void
  onClose?: () => void
}) {
  const { t } = useTranslation()
  // It slides out over a terminal that has already moved up.
  const [here, setHere] = useState(up)
  if (up && !here) setHere(true)
  useEffect(() => {
    if (up || !here) return
    const timer = window.setTimeout(() => setHere(false), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [up, here])
  if (!here) return null

  return (
    <section
      aria-label={t('mobile.install.offerTitle')}
      className="install-banner"
      data-leaving={up ? undefined : ''}
      inert={!up}
    >
      <button
        className="install-banner-open"
        onClick={onOpen}
        type="button"
        {...PRESS}
      >
        <AppIcon className="size-7" />
        <span className="min-w-0 truncate">
          {t('mobile.install.offerTitle')}
        </span>
      </button>
      <button
        aria-label={t('common.dismiss')}
        className="pl-press-soft absolute right-0 bottom-0 flex size-11 items-center justify-center"
        onClick={onClose}
        type="button"
        {...PRESS}
      >
        <X aria-hidden className="size-[18px] stroke-[2.25]" />
      </button>
    </section>
  )
}
