// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which lists a pair is on. It hangs from the star that was pressed, and every
 * press is done at once: the coin jumps into the list, or drops out of it.
 */
import { useMemo, useRef, useState } from 'react'
import { CornerDownLeft, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover } from '@base-ui/react/popover'
import { formatInstrumentRef } from '@pairlens/shared/market-ref'
import { ListRow, Seats } from './list-row'
import { RefLogo } from './ref-logo'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { KeyboardEvent } from 'react'

import { PairSymbol } from '@/components/pair-picker/pair-avatar'
import { useInstrumentsBySymbols } from '@/hooks/use-market-instruments'
import { kick } from '@/lib/motion/travel'
import {
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'

/** Once, above every page: any star opens it. */
export function WatchMenu() {
  const menu = useWatchlistsStore((state) => state.menu)
  const close = useWatchlistsStore((state) => state.closeWatchMenu)
  // Still there while it closes.
  const last = useRef(menu)
  if (menu) last.current = menu
  const shown = last.current
  const anchor = useMemo(() => shown && placeOf(shown.anchor), [shown])

  return (
    <Popover.Root
      open={menu !== null}
      onOpenChange={(open, details) => {
        if (open) return
        // Its own star closes it itself, on the click.
        const { target } = details.event
        if (
          details.reason === 'outside-press' &&
          target instanceof Node &&
          menu?.anchor.contains(target)
        ) {
          return
        }
        // This Esc is spent, or the chart leaves full screen with it.
        if (details.reason === 'escape-key') details.event.preventDefault()
        close()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          alignOffset={-6}
          sideOffset={6}
          collisionPadding={8}
          className="watch-place"
        >
          <Popover.Popup className="watch-menu pds-float">
            {shown ? (
              <Lists
                key={formatInstrumentRef(shown.target)}
                target={shown.target}
              />
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/**
 * It stays where it opened. A star that is pressed can send its row to the top
 * of the table, and the lists would slide away under the pointer.
 */
function placeOf(element: Element) {
  const size = () => `${window.innerWidth}:${window.innerHeight}`
  let box = element.getBoundingClientRect()
  let at = size()
  return {
    contextElement: element,
    getBoundingClientRect: () => {
      if (at !== size() && element.isConnected) {
        at = size()
        box = element.getBoundingClientRect()
      }
      return box
    },
  }
}

function Lists({ target }: { target: InstrumentRef }) {
  const { t } = useTranslation()
  const lists = useWatchlistsStore((state) => state.state.lists)
  const coinRef = useRef<HTMLSpanElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  /** Made here a moment ago, so its coin has yet to arrive. */
  const [made, setMade] = useState<string | null>(null)

  const key = formatInstrumentRef(target)
  const rows = lists.map((list) => {
    const entries = list.symbols.map(readWatchlistEntry)
    const others = entries.filter((entry) => formatInstrumentRef(entry) !== key)
    return { list, others, on: others.length < entries.length }
  })
  const on = rows.filter((row) => row.on)

  const toggle = (id: string, isOn: boolean) => {
    const { addToWatchlist, removeFromWatchlist } =
      useWatchlistsStore.getState()
    if (isOn) removeFromWatchlist(target, id)
    else addToWatchlist(target, [id])
  }

  const create = (name: string) => {
    const { addToWatchlist, createList } = useWatchlistsStore.getState()
    // A second list with the same name is a mistake nobody wants to look for.
    const same = rows.find(
      ({ list }) => list.name.toLowerCase() === name.toLowerCase(),
    )
    if (same) {
      if (same.on) {
        kick(listRef.current?.querySelector(`[data-list="${same.list.id}"]`))
      }
      addToWatchlist(target, [same.list.id])
      return
    }
    const id = createList(name)
    setMade(id)
    addToWatchlist(target, [id])
  }

  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const stops = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[data-watch-stop]'),
    ]
    const at = stops.findIndex((stop) => stop === document.activeElement)
    const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)]
    event.preventDefault()
    next?.focus()
  }

  return (
    <div onKeyDown={walk}>
      <header className="watch-head">
        <RefLogo ref={coinRef} of={target} className="size-9 text-xs" />
        <div className="min-w-0 flex-1">
          <Popover.Title className="watch-name">
            <Name of={target} />
          </Popover.Title>
          <Popover.Description className="watch-where">
            {on.length > 0
              ? t('watchlist.isOn', {
                  lists: on.map(({ list }) => list.name).join(', '),
                })
              : t('watchlist.isNowhere')}
          </Popover.Description>
        </div>
      </header>
      <div
        ref={listRef}
        role="group"
        aria-label={t('watchlist.addTitle')}
        className="watch-lists"
      >
        {rows.map((row) => (
          <ListRow
            key={row.list.id}
            coin={target}
            from={coinRef}
            made={row.list.id === made}
            onPress={() => toggle(row.list.id, row.on)}
            {...row}
          />
        ))}
      </div>
      <NewList key={made} coin={target} grows={made !== null} onName={create} />
    </div>
  )
}

/** "Bitcoin", and the pair it is watched as beside it. */
function Name({ of: { cls, id, market } }: { of: InstrumentRef }) {
  const symbols = useMemo(() => [id], [id])
  const { items } = useInstrumentsBySymbols(symbols)
  const known = items.find((item) => item.symbol === id)?.name
  const symbol = (
    <PairSymbol
      symbol={id}
      assetClass={cls}
      market={market}
      className={known ? 'font-normal text-muted-foreground' : 'font-sans'}
    />
  )
  if (!known || known === id || cls === 'prediction' || cls === 'nft') {
    return symbol
  }
  return (
    <>
      <span className="truncate">{known}</span>
      <span className="watch-symbol">{symbol}</span>
    </>
  )
}

/** The last row. Pressed, it is where the name is typed. */
function NewList({
  coin,
  grows,
  onName,
}: {
  coin: InstrumentRef
  /** The one before it has just become a list, and this one makes room. */
  grows: boolean
  onName: (name: string) => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState<string | null>(null)
  /** Named or not, the keyboard goes back to the row it came from. */
  const [typedHere, setTypedHere] = useState(false)

  if (name === null) {
    return (
      <button
        type="button"
        autoFocus={typedHere}
        data-watch-stop
        data-grows={grows || undefined}
        className="watch-row watch-new"
        onClick={() => {
          setTypedHere(true)
          setName('')
        }}
      >
        <span className="watch-coins">
          <Seats>
            <Plus />
          </Seats>
        </span>
        <span className="truncate">{t('watchlist.newWatchlist')}</span>
      </button>
    )
  }

  const typed = name.trim()
  return (
    <form
      className="watch-row"
      data-naming
      onSubmit={(event) => {
        event.preventDefault()
        if (!typed) return
        setName(null)
        onName(typed)
      }}
    >
      <span className="watch-coins">
        <Seats />
        <span className="watch-coin">
          <RefLogo of={coin} />
        </span>
      </span>
      <input
        autoFocus
        className="watch-input"
        aria-label={t('watchlist.newWatchlist')}
        placeholder={t('watchlist.listNamePlaceholder')}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (!typed) setName(null)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          // Only the name is dropped, the menu stays.
          event.preventDefault()
          event.stopPropagation()
          setName(null)
        }}
      />
      <button
        type="submit"
        disabled={!typed}
        aria-label={t('common.create')}
        title={t('common.create')}
        className="watch-enter"
      >
        <CornerDownLeft />
      </button>
    </form>
  )
}
