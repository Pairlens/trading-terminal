// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'

import type { ErrorComponentProps } from '@tanstack/react-router'
import { MessageAction, MessageCard } from '@/components/chrome/page-message'
import { endBoot } from '@/lib/boot-screen'

/**
 * The last stop for a render error anywhere in the app.
 *
 * Without it the router falls back to its own unstyled panel, which offers no
 * way out: a route that throws on every render (a bad persisted layout, a
 * provider that went missing) reappears identically on reload, and the user is
 * stuck with a white page. So the three escapes that actually work are here —
 * re-render, hard reload, and a full document load of the home board, which is
 * the only one that also drops whatever in-memory state poisoned the tree.
 */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation()
  const [showDetails, setShowDetails] = useState(false)
  const message = error instanceof Error ? error.message : String(error)
  useEffect(endBoot, [])

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <MessageCard
        title={t('routes.crash.title')}
        body={t('routes.crash.description')}
        more={
          <>
            <button
              type="button"
              aria-expanded={showDetails}
              className="mt-5 cursor-pointer text-[13px] font-medium underline decoration-current/40 underline-offset-4 hover:decoration-current"
              onClick={() => setShowDetails((prev) => !prev)}
            >
              {t('routes.crash.details')}
            </button>
            {showDetails && (
              <pre className="bg-solid-foreground/8 mt-3 max-h-56 w-full overflow-auto rounded-[12px] p-3 text-left font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap select-text">
                {message}
                {error instanceof Error && error.stack
                  ? `\n\n${error.stack}`
                  : ''}
              </pre>
            )}
          </>
        }
      >
        <MessageAction onClick={reset}>
          <RefreshCw className="size-[18px]" aria-hidden />
          {t('common.retry')}
        </MessageAction>
        <MessageAction quiet onClick={() => window.location.reload()}>
          {t('routes.crash.reload')}
        </MessageAction>
        <MessageAction quiet onClick={() => window.location.assign('/')}>
          {t('routes.goHome')}
        </MessageAction>
      </MessageCard>
    </div>
  )
}
