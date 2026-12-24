// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The last line of the list: who is still being asked, what they found further
 * down, and who did not answer.
 *
 * It is the only place the search says it is busy. The rows above it are
 * already the answer, so nothing up there waits for it.
 */
import { ArrowDown, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { clock } from './result-block'
import { SourceLogo, useSourceNames } from './search-sources'
import type { SearchSource } from '@/hooks/use-instrument-search'
import { DEX_CHAINS } from '@/lib/dex/chain-catalog'

export type TailState =
  | { kind: 'offline'; pricedAt: number | null }
  | { kind: 'waiting'; ids: Array<string>; more: number }
  | { kind: 'failed'; ids: Array<string> }
  | { kind: 'found'; ids: Array<string>; more: number }

/** What the line says, or null when there is nothing left to say. */
export function tailState({
  online,
  pricedAt,
  sources,
  below,
}: {
  online: boolean
  pricedAt: number | null
  sources: Array<SearchSource>
  /** Late rows out of sight: who found them, and how many. */
  below: { ids: Array<string>; count: number }
}): TailState | null {
  if (!online) return { kind: 'offline', pricedAt }
  const ids = (status: SearchSource['status']) =>
    sources.filter((s) => s.status === status).map((s) => s.id)
  const waiting = ids('waiting')
  if (waiting.length > 0) {
    return { kind: 'waiting', ids: waiting, more: below.count }
  }
  const failed = ids('failed')
  if (failed.length > 0) return { kind: 'failed', ids: failed }
  if (below.count > 0) {
    return { kind: 'found', ids: below.ids, more: below.count }
  }
  return null
}

type SearchTailProps = {
  state: TailState
  onRetry: () => void
  onMore: () => void
  /** On its own line under the list, with a button for a thumb. */
  phone?: boolean
}

export function SearchTail({ state, onRetry, onMore, phone }: SearchTailProps) {
  const { t, i18n } = useTranslation()
  const nameOf = useSourceNames()
  const list = (names: Array<string>) =>
    new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(names)

  /** Four chains are "4 chains"; three names still fit as names. */
  const names = (ids: Array<string>): string => {
    const chains = ids.filter((id) => DEX_CHAINS.some((c) => c.market === id))
    return list(
      ids.length > 3 && chains.length > 1
        ? [
            t('search.tail.chains', { count: chains.length }),
            ...ids.filter((id) => !chains.includes(id)).map(nameOf),
          ]
        : ids.map(nameOf),
    )
  }

  let logos: Array<string> = []
  let text: React.ReactNode = null
  let button: React.ReactNode = null
  const more = (count: number) =>
    count > 0 ? (
      <TailButton onClick={onMore} phone={phone}>
        {t('search.tail.more', { count })}
        <ArrowDown className="size-[15px]" />
      </TailButton>
    ) : null

  switch (state.kind) {
    case 'offline':
      text = (
        <>
          <b className="font-semibold">{t('search.tail.offline')}</b>{' '}
          {state.pricedAt !== null &&
            t('search.tail.pricesFrom', {
              time: clock(state.pricedAt, i18n.language),
            })}
        </>
      )
      break
    case 'waiting':
      logos = state.ids
      text = t('search.tail.waiting', { names: names(state.ids) })
      button = more(state.more)
      break
    case 'failed':
      logos = state.ids
      text = (
        <>
          <b className="font-semibold">
            {t('search.tail.failed', { names: names(state.ids) })}
          </b>{' '}
          {t('search.tail.everythingElse')}
        </>
      )
      button = (
        <TailButton onClick={onRetry} phone={phone}>
          {t('search.tail.retry')}
        </TailButton>
      )
      break
    case 'found':
      logos = state.ids
      text = t('search.tail.found', { names: names(state.ids) })
      button = more(state.more)
  }

  return (
    // What scrolls under it must not come out again below it.
    <div
      className={cn(
        'search-tail',
        phone
          ? 'shrink-0'
          : 'absolute right-0 bottom-0 left-0 z-[2] pr-[11px] pb-1 pl-0.5 before:absolute before:inset-x-0 before:top-1/2 before:bottom-0 before:bg-popover',
      )}
    >
      <div
        role="status"
        className={cn(
          'relative flex items-center gap-3 bg-key pr-1.5',
          // A phone has no room for the whole sentence on one line.
          phone
            ? 'min-h-12 rounded-[15px] py-1.5 pl-[13px] text-[13.5px] leading-tight'
            : 'h-11 rounded-board pl-[11px] text-[13.5px] whitespace-nowrap',
        )}
      >
        <span className="flex">
          {state.kind === 'offline' ? (
            <WifiOff className="size-5 text-muted-foreground" />
          ) : (
            logos.slice(0, 8).map((id, i) => (
              <span
                key={id}
                data-tail-logo={id}
                className={cn(
                  'shrink-0',
                  i > 0 && '-ml-[5px]',
                  state.kind === 'waiting' && 'search-hop',
                  state.kind === 'failed' && 'opacity-65 grayscale',
                )}
                style={{ animationDelay: `${i * 110}ms` }}
              >
                <SourceLogo id={id} />
              </span>
            ))
          )}
        </span>
        <p
          className={cn('min-w-0 flex-1', phone ? 'line-clamp-2' : 'truncate')}
        >
          {text}
        </p>
        {button}
      </div>
    </div>
  )
}

function TailButton({
  children,
  onClick,
  phone,
}: {
  children: React.ReactNode
  onClick: () => void
  phone?: boolean
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onClick}
      className={cn(
        'flex shrink-0 cursor-pointer items-center gap-1.5 bg-solid leading-none whitespace-nowrap font-semibold text-solid-foreground active:translate-y-0.5',
        phone
          ? 'h-9 rounded-[11px] px-[13px] text-sm'
          : 'h-8 rounded-chip px-[11px] text-[13.5px]',
      )}
    >
      {children}
    </button>
  )
}
