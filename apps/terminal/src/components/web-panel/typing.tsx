// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where the words being typed can go, over the page while somebody types. */
import { Globe } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { SiteLogo } from './site-logo'
import { PageRows } from './start-page'
import type { SiteId } from '@/lib/web-panel/sites'
import type { Suggestion } from '@/lib/web-panel/address'
import type { VisitedPage } from '@/stores/web-memory-store'
import { hostOf } from '@/lib/web-panel/address'

const FINDS: Partial<Record<SiteId, string>> = {
  x: 'webPane.finds.x',
  youtube: 'webPane.finds.youtube',
  'google-news': 'webPane.finds.googleNews',
  reddit: 'webPane.finds.reddit',
}

export function Typing({
  suggestions,
  at,
  onPick,
  before,
  onPage,
}: {
  suggestions: ReadonlyArray<Suggestion>
  /** The one Enter takes. */
  at: number
  onPick: (suggestion: Suggestion) => void
  before: ReadonlyArray<VisitedPage>
  onPage: (page: VisitedPage) => void
}) {
  const { t } = useTranslation()
  return (
    <div
      className="h-full space-y-5 overflow-y-auto overscroll-contain py-1"
      // The field keeps the focus, so a press here is not "somewhere else".
      onPointerDown={(event) => event.preventDefault()}
    >
      {suggestions.length > 0 && (
        <div role="listbox" aria-label={t('webPane.address')}>
          {suggestions.map((suggestion, i) => (
            <button
              key={suggestion.url}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              onClick={() => onPick(suggestion)}
              className={cn(
                'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2 text-left text-sm hover:bg-well',
                i === at && 'bg-well',
              )}
            >
              {suggestion.kind === 'site' ? (
                <SiteLogo site={suggestion.site.id} className="size-5" />
              ) : (
                <Globe className="size-5 shrink-0 text-quiet" />
              )}
              <span className="min-w-0 flex-1 truncate">
                {suggestion.kind === 'address' ? (
                  <Trans
                    i18nKey="webPane.goTo"
                    values={{ address: hostOf(suggestion.url) }}
                    components={{ b: <b key="b" className="font-semibold" /> }}
                  />
                ) : suggestion.kind === 'site' ? (
                  <Trans
                    i18nKey="webPane.onSite"
                    values={{
                      words: suggestion.words,
                      site: suggestion.site.name,
                    }}
                    components={{ b: <b key="b" className="font-semibold" /> }}
                  />
                ) : (
                  <Trans
                    i18nKey="webPane.onTheWeb"
                    values={{ words: suggestion.words }}
                    components={{ b: <b key="b" className="font-semibold" /> }}
                  />
                )}
              </span>
              <span className="shrink-0 text-[12.5px] text-quiet">
                {suggestion.kind === 'web'
                  ? 'DuckDuckGo'
                  : suggestion.kind === 'site' && FINDS[suggestion.site.id]
                    ? t(FINDS[suggestion.site.id] ?? '')
                    : ''}
              </span>
            </button>
          ))}
        </div>
      )}
      <PageRows title={t('webPane.before')} pages={before} onPage={onPage} />
    </div>
  )
}
