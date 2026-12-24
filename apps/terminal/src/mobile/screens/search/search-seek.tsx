// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Nothing on this phone has that name and somebody else is still being asked:
 * who they are, and a key that opens the first thing any of them finds.
 */
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isTokenAddress } from '@pairlens/market-engine/token-directory'

import { cn } from '@pairlens/ui'
import { PRESS } from '../../primitives/press'
import type { SearchSource } from '@/hooks/use-instrument-search'
import {
  SourceLogo,
  useSourceNames,
} from '@/components/omni-search/search-sources'

export function SearchSeek({
  query,
  sources,
  eager,
  onEager,
}: {
  query: string
  sources: Array<SearchSource>
  /** It was pressed: the first answer opens by itself. */
  eager: boolean
  onEager: () => void
}) {
  const { t } = useTranslation()
  const nameOf = useSourceNames()
  // A logo that has answered steps back where it stands.
  const asked = [...sources].sort((a, b) => (a.id < b.id ? -1 : 1))
  const columns = asked.length < 2 ? 1 : asked.length < 6 ? 3 : 4
  const logo =
    asked.length < 2 ? 'size-24' : asked.length < 6 ? 'size-16' : 'size-[50px]'
  return (
    <div className="search-asked flex flex-col rounded-[20px] bg-raised p-4 pt-[18px]">
      <p className="text-[15.5px] leading-[1.4]">
        {t(
          isTokenAddress(query)
            ? 'search.seek.askingChains'
            : 'search.seek.asking',
        )}
      </p>
      <div
        className="mt-[22px] mb-5 grid gap-x-1 gap-y-[18px]"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {asked.map(({ id, status }, i) => (
          <span
            className={cn(
              'grid justify-items-center gap-[7px] transition-opacity duration-250',
              status !== 'waiting' && 'opacity-22',
            )}
            key={id}
          >
            <span
              className={cn(
                'transition-transform duration-250',
                status === 'waiting' ? 'search-hop' : 'scale-72',
              )}
              style={{ animationDelay: `${i * 120}ms` }}
            >
              <SourceLogo className={logo} id={id} />
            </span>
            <span className="text-center text-xs leading-[1.15] font-medium text-muted-foreground">
              {nameOf(id)}
            </span>
          </span>
        ))}
      </div>
      <button
        aria-pressed={eager}
        className={cn(
          'pl-press min-h-[52px] rounded-[15px] px-[18px] py-2 text-left font-display text-[17px] leading-tight font-semibold tracking-[-0.03em]',
          eager ? 'bg-key text-foreground' : 'bg-solid text-solid-foreground',
        )}
        onClick={onEager}
        type="button"
        {...PRESS}
      >
        {t(eager ? 'search.seek.opensWhenFound' : 'search.seek.openFirst')}
      </button>
    </div>
  )
}

/** Everyone has answered and nobody has it. The words go to the assistant. */
export function SearchAsk({
  words,
  onAsk,
}: {
  words: string
  onAsk: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      className="pl-press search-arrives grid w-full gap-3 rounded-[24px] rounded-tl-[7px] bg-field-iris p-5 text-left text-ink"
      onClick={onAsk}
      type="button"
      {...PRESS}
    >
      <b className="font-display text-[30px] leading-[1.02] font-bold tracking-[-0.05em] [overflow-wrap:anywhere]">
        {words}
      </b>
      <span className="text-sm leading-[1.4]">{t('search.nothingHere')}</span>
      <span className="flex items-center gap-2 text-base font-semibold">
        {t('search.do.ask')}
        <ArrowRight aria-hidden className="size-5" />
      </span>
    </button>
  )
}
