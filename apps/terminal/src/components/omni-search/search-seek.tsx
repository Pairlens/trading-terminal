// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Nothing on this device has that name, and nobody else has answered yet: the
 * words as they were typed, and everyone who is being asked for them.
 *
 * Enter already works here. It opens the first thing anybody finds.
 */
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import { isTokenAddress } from '@pairlens/market-engine/token-directory'

import { EnterButton } from './result-block'
import { SourceLogo, useSourceNames } from './search-sources'
import type { SearchSource } from '@/hooks/use-instrument-search'

type SearchSeekProps = {
  query: string
  sources: Array<SearchSource>
  /** Enter was pressed: it opens by itself as soon as there is something. */
  eager: boolean
  onEnter: () => void
  /** It is about to go: a copy of it as it stands, to pour the answer over. */
  onLeave: (ghost: HTMLElement) => void
}

export function SearchSeek({
  query,
  sources,
  eager,
  onEnter,
  onLeave,
}: SearchSeekProps) {
  const { t } = useTranslation()
  const nameOf = useSourceNames()
  const node = useRef<HTMLDivElement>(null)
  const leave = useRef(onLeave)
  leave.current = onLeave
  useLayoutEffect(() => {
    const panel = node.current
    return () => {
      if (panel) leave.current(panel.cloneNode(true) as HTMLElement)
    }
  }, [])
  const isAddress = isTokenAddress(query)
  const words =
    query.length > 24 ? `${query.slice(0, 6)}…${query.slice(-4)}` : query
  const size = isAddress
    ? 58
    : query.length > 20
      ? 44
      : query.length > 12
        ? 60
        : query.length > 7
          ? 84
          : 118
  // The order they answer in is not the order they are drawn in here: a logo
  // that has answered steps back where it stands.
  const asked = [...sources].sort((a, b) => (a.id < b.id ? -1 : 1))
  const columns = asked.length < 3 ? 1 : asked.length < 6 ? 3 : 4
  const logo =
    asked.length < 3
      ? 'size-[150px]'
      : asked.length < 6
        ? 'size-[92px]'
        : 'size-[76px]'

  return (
    <div
      ref={node}
      className="search-block-in absolute inset-0 flex flex-col px-7 pt-[22px] pb-5 text-foreground"
    >
      <header className="text-[13.5px] font-semibold">
        {t(isAddress ? 'search.seek.address' : 'search.seek.lookingFor')}
      </header>
      <h2
        className="mt-auto max-w-[46%] font-display leading-none font-bold tracking-[-0.06em] [overflow-wrap:anywhere]"
        style={{ fontSize: size }}
      >
        {words}
      </h2>
      <p className="mt-3 max-w-[340px] text-[17px] leading-[1.4] text-muted-foreground">
        {t(isAddress ? 'search.seek.askingChains' : 'search.seek.asking')}
      </p>
      <div
        className="absolute top-0 right-5 bottom-[78px] grid w-[470px] content-center gap-x-2 gap-y-[26px]"
        style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
      >
        {asked.map(({ id, status }, i) => (
          <span
            key={id}
            data-seek-logo={id}
            className={cn(
              'search-asked grid justify-items-center gap-[9px] transition-opacity duration-250',
              status !== 'waiting' && 'opacity-22',
            )}
            style={{ animationDelay: `${i * 26}ms` }}
          >
            <span
              className={cn(
                'transition-transform duration-250',
                status === 'waiting' ? 'search-hop' : 'scale-72',
              )}
              style={{ animationDelay: `${i * 120}ms` }}
            >
              <SourceLogo id={id} className={logo} />
            </span>
            <em className="text-center text-[13.5px] leading-[1.15] font-medium text-muted-foreground not-italic">
              {nameOf(id)}
            </em>
          </span>
        ))}
      </div>
      <EnterButton
        onClick={onEnter}
        className={cn(
          'mt-[26px]',
          eager
            ? 'bg-key text-foreground [&_kbd]:bg-raised'
            : 'bg-solid text-solid-foreground [&_kbd]:bg-solid-foreground/14',
        )}
      >
        {t(eager ? 'search.seek.opensWhenFound' : 'search.seek.openFirst')}
      </EnterButton>
    </div>
  )
}
