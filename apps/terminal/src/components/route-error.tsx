// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import type { ErrorComponentProps } from '@tanstack/react-router'

const QUIET =
  'h-[46px] rounded-[13px] px-[18px] text-[15px] text-solid-foreground hover:bg-solid-foreground/10 hover:text-solid-foreground'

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

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="bg-solid text-solid-foreground w-full max-w-[560px] rounded-[24px] p-6 sm:p-7">
        <h1 className="font-display text-[clamp(32px,5vw,44px)] leading-[0.94] font-bold tracking-[-0.06em] text-balance">
          {t('routes.crash.title')}
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed">
          {t('routes.crash.description')}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button
            className="bg-solid-foreground text-solid hover:bg-solid-foreground/90 h-[46px] rounded-[13px] px-[18px] text-[15px]"
            onClick={reset}
          >
            <RefreshCw className="size-[18px]" aria-hidden />
            {t('common.retry')}
          </Button>
          <Button
            variant="ghost"
            className={QUIET}
            onClick={() => window.location.reload()}
          >
            {t('routes.crash.reload')}
          </Button>
          <Button
            variant="ghost"
            className={QUIET}
            onClick={() => window.location.assign('/')}
          >
            {t('routes.goHome')}
          </Button>
        </div>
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
            {error instanceof Error && error.stack ? `\n\n${error.stack}` : ''}
          </pre>
        )}
      </div>
    </div>
  )
}
