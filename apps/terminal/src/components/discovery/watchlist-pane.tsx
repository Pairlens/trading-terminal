// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Check,
  ChevronDown,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Input } from '@pairlens/ui/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'

import { DEFAULT_WATCHLIST_ID } from '@pairlens/persistence'
import type { ReactNode } from 'react'
import type { DragEndEvent } from '@dnd-kit/core'

import type { Instrument } from '@pairlens/shared/instrument-types'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import { formatMove, moveClass, moveTone } from '@/lib/format-move'
import { formatPrice } from '@/lib/format-price'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { entryToInstrumentRef, entryToMarketRef } from '@/lib/market-ref/entry'
import { chartLinkProps } from '@/lib/market-ref/link'
import { useInstrumentsBySymbols } from '@/hooks/use-market-instruments'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useTickerStream } from '@/hooks/use-ticker-stream'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useActivePair } from '@/lib/active-pair-context'
import {
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'
import {
  PairAvatar,
  PairLogo,
  PairSymbol,
} from '@/components/pair-picker/pair-avatar'
import { PairSearchResults } from '@/components/pair-picker/pair-search-results'
import { PaneHeaderSlot } from '@/components/layout/pane-header-slot'
import { PaneTransition } from '@/components/layout/pane-transition'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { TickArrow } from '@/components/tick-arrow'
import { useGaveUp } from '@/hooks/use-gave-up'
import { usePriceTick } from '@/hooks/use-price-tick'

/** One row: a coin, its names, a trend and a price. */
const ROW_HEIGHT = 42

export function WatchlistPane() {
  const { t } = useTranslation()
  const { activePair } = useActivePair()
  const state = useWatchlistsStore((s) => s.state)
  const removeFromWatchlist = useWatchlistsStore((s) => s.removeFromWatchlist)
  const reorderSymbols = useWatchlistsStore((s) => s.reorderSymbols)
  const setActiveList = useWatchlistsStore((s) => s.setActiveList)
  const createList = useWatchlistsStore((s) => s.createList)
  const deleteList = useWatchlistsStore((s) => s.deleteList)
  const renameList = useWatchlistsStore((s) => s.renameList)

  const lists = state.lists
  const activeList = lists.find((l) => l.id === state.activeListId) ?? lists[0]

  // Sort symbols for the query key so reordering doesn't trigger a refetch
  // The catalog is symbol-keyed, so it is asked for display ids rather than
  // for the stored refs themselves.
  const listRefs = useMemo(
    () => activeList.symbols.map(readWatchlistEntry),
    [activeList.symbols],
  )
  const sortedSymbols = useMemo(
    () => [...listRefs.map((r) => r.id)].sort(),
    [listRefs],
  )
  const { items: instruments } = useInstrumentsBySymbols(sortedSymbols)

  const watchlistItems = useMemo(() => {
    if (!instruments.length) return []
    const bySymbol = new Map(instruments.map((i) => [i.symbol, i]))
    return listRefs
      .map((ref) => bySymbol.get(ref.id))
      .filter((i): i is Instrument => i !== undefined)
  }, [listRefs, instruments])

  // User's preferred market (last selected in the chart terminal).
  const { markets: availableMarkets, defaultMarket } = useAvailableMarkets()
  const [preferredMarket] = usePersistedState('terminal.market', defaultMarket)
  const validPreferred = availableMarkets.some(
    (m) => m.value === preferredMarket,
  )
    ? preferredMarket
    : defaultMarket

  // Resolve each row's venue up front: a stocks instrument can't stream from a
  // crypto exchange, so it has to leave the sticky market for one that serves
  // its asset class. The shared resolver owns that decision now, including the
  // class-spelling normalization that used to make every crypto row miss.
  const resolveMarket = usePreferredMarketResolver()
  const marketBySymbol = useMemo(
    () =>
      new Map(
        watchlistItems.map((inst) => [
          inst.symbol,
          resolveMarket(inst.assetClass),
        ]),
      ),
    [watchlistItems, resolveMarket],
  )

  // Connector-switch transition: every row re-resolves and re-subscribes its
  // ticker when the preferred market changes. The rows keep their cached prices
  // (so the list never blanks), so a brief dim→crossfade pulse is the honest cue
  // that the whole list is repricing to a new connector.
  const preferredMarketLabel =
    availableMarkets.find((m) => m.value === validPreferred)?.label ??
    validPreferred
  const [switchPhase, setSwitchPhase] = useState<'switching' | 'live'>('live')
  const prevPreferredRef = useRef(validPreferred)
  useEffect(() => {
    if (prevPreferredRef.current === validPreferred) return
    prevPreferredRef.current = validPreferred
    setSwitchPhase('switching')
    const timer = setTimeout(() => setSwitchPhase('live'), 450)
    return () => clearTimeout(timer)
  }, [validPreferred])

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const priceCacheRef = useRef<Map<string, CachedTicker>>(new Map())

  const rowVirtualizer = useVirtualizer({
    count: watchlistItems.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 5,
  })

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  )

  // Flag to suppress navigation after a drag — checked by each item's onClick.
  const justDraggedRef = useRef(false)

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      justDraggedRef.current = true
      requestAnimationFrame(() => {
        justDraggedRef.current = false
      })

      const { active, over } = event
      if (!over || active.id === over.id) return
      const fromIndex = watchlistItems.findIndex((i) => i.symbol === active.id)
      const toIndex = watchlistItems.findIndex((i) => i.symbol === over.id)
      if (fromIndex !== -1 && toIndex !== -1) {
        reorderSymbols(fromIndex, toIndex)
      }
    },
    [watchlistItems, reorderSymbols],
  )

  // The keyboard's way to do what a drag does.
  const handleMove = useCallback(
    (symbol: string, by: -1 | 1) => {
      const from = watchlistItems.findIndex((i) => i.symbol === symbol)
      const to = from + by
      if (from === -1 || to < 0 || to >= watchlistItems.length) return
      reorderSymbols(from, to)
    },
    [watchlistItems, reorderSymbols],
  )

  // --- Inline rename state ---
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const renameInputRef = useRef<HTMLInputElement>(null)

  const startRename = useCallback((listId: string, currentName: string) => {
    setRenamingId(listId)
    setRenameValue(currentName)
    // focus after render
    setTimeout(() => renameInputRef.current?.focus(), 0)
  }, [])

  const commitRename = useCallback(() => {
    if (renamingId && renameValue.trim()) {
      renameList(renamingId, renameValue.trim())
    }
    setRenamingId(null)
  }, [renamingId, renameValue, renameList])

  // --- Confirm delete state ---
  const [deletingList, setDeletingList] = useState<{
    id: string
    name: string
  } | null>(null)

  // --- New list dialog ---
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [newListName, setNewListName] = useState('')

  const commitCreate = useCallback(() => {
    const name = newListName.trim()
    if (name) {
      createList(name)
    }
    setIsCreateOpen(false)
    setNewListName('')
  }, [newListName, createList])

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* The shell's header says "Watchlist"; beside it, WHICH list. */}
      <PaneHeaderSlot>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t('watchlist.switchList')}
            className="flex h-6 min-w-0 cursor-pointer items-center gap-1 rounded-pick px-1.5 text-[12.5px] text-muted-foreground outline-hidden transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-raised aria-expanded:text-foreground"
          >
            <span className="truncate">{activeList.name}</span>
            <span className="tabular-nums">{activeList.symbols.length}</span>
            <ChevronDown className="size-3 shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            {lists.map((list) => (
              <DropdownMenuItem
                key={list.id}
                className="group/list h-9"
                onClick={() => setActiveList(list.id)}
              >
                <Check
                  className={cn(
                    'size-3.5 shrink-0',
                    list.id !== activeList.id && 'opacity-0',
                  )}
                />
                <span className="min-w-0 truncate">{list.name}</span>
                <span className="mr-auto text-muted-foreground tabular-nums">
                  {list.symbols.length}
                </span>
                {list.id !== DEFAULT_WATCHLIST_ID && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={t('watchlist.rename', { name: list.name })}
                    title={t('watchlist.rename', { name: list.name })}
                    onClick={(e) => {
                      e.stopPropagation()
                      startRename(list.id, list.name)
                    }}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                )}
                {list.id !== DEFAULT_WATCHLIST_ID && lists.length > 1 && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={t('watchlist.deleteList', { name: list.name })}
                    title={t('watchlist.deleteList', { name: list.name })}
                    onClick={(e) => {
                      e.stopPropagation()
                      setDeletingList({ id: list.id, name: list.name })
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setIsCreateOpen(true)}>
              <Plus className="size-3.5" />
              {t('watchlist.newWatchlist')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AddSymbolButton
          listId={activeList.id}
          listSymbols={activeList.symbols}
        />
      </PaneHeaderSlot>

      {renamingId !== null && (
        <form
          className="flex shrink-0 items-center gap-1 py-1"
          onSubmit={(e) => {
            e.preventDefault()
            commitRename()
          }}
        >
          <Input
            ref={renameInputRef}
            className="h-8 min-w-0 flex-1"
            aria-label={t('watchlist.rename', { name: renameValue })}
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setRenamingId(null)
            }}
          />
          <Button size="icon-sm" variant="ghost" type="submit">
            <Check />
          </Button>
        </form>
      )}

      {/* Empty state */}
      <PaneTransition
        className="relative flex min-h-0 flex-1 flex-col"
        phase={switchPhase}
        marketLabel={preferredMarketLabel}
      >
        {watchlistItems.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <Star className="mb-3 size-7 text-muted-foreground" />
            <p className="text-sm font-medium">{t('watchlist.emptyTitle')}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('watchlist.emptyDescription')}
            </p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={watchlistItems.map((i) => i.symbol)}
              strategy={verticalListSortingStrategy}
            >
              <div
                ref={scrollContainerRef}
                data-watchlist-rows
                className="-mx-2 flex-1 overflow-auto px-2"
              >
                {(() => {
                  const virtualItems = rowVirtualizer.getVirtualItems()
                  const virtualPaddingTop = virtualItems[0]?.start ?? 0
                  const virtualPaddingBottom =
                    virtualItems.length > 0
                      ? rowVirtualizer.getTotalSize() -
                        (virtualItems[virtualItems.length - 1]?.end ?? 0)
                      : 0
                  return (
                    <>
                      {virtualPaddingTop > 0 && (
                        <div style={{ height: virtualPaddingTop }} />
                      )}
                      {virtualItems.map((virtualRow) => {
                        const inst = watchlistItems[virtualRow.index]
                        return (
                          <SortableWatchlistItem
                            key={inst.symbol}
                            inst={inst}
                            listId={activeList.id}
                            isActive={inst.symbol === activePair?.pairKey}
                            market={
                              marketBySymbol.get(inst.symbol) ?? validPreferred
                            }
                            priceCache={priceCacheRef}
                            justDraggedRef={justDraggedRef}
                            onRemove={removeFromWatchlist}
                            onMove={handleMove}
                          />
                        )
                      })}
                      {virtualPaddingBottom > 0 && (
                        <div style={{ height: virtualPaddingBottom }} />
                      )}
                    </>
                  )
                })()}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </PaneTransition>

      {/* Create watchlist dialog */}
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateOpen(false)
            setNewListName('')
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              commitCreate()
            }}
          >
            <DialogHeader>
              <DialogTitle>{t('watchlist.newWatchlist')}</DialogTitle>
              <DialogDescription>
                {t('watchlist.createDescription')}
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              className="mt-4"
              placeholder={t('watchlist.listNamePlaceholder')}
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
            />
            <DialogFooter className="mt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsCreateOpen(false)
                  setNewListName('')
                }}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={!newListName.trim()}>
                {t('common.create')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm delete dialog */}
      <AlertDialog
        open={deletingList !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingList(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('watchlist.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('watchlist.deleteDescription', {
                name: deletingList?.name ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletingList) {
                  deleteList(deletingList.id)
                  setDeletingList(null)
                }
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// --- Add symbol popover ---

function AddSymbolButton({
  listId,
  listSymbols,
}: {
  listId: string
  listSymbols: Array<string>
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const addToWatchlist = useWatchlistsStore((s) => s.addToWatchlist)
  const [, setAssetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )

  // Stored entries are refs; the search rows compare symbols, so this is the
  // display id of each entry rather than its raw stored string.
  const listSymbolsSet = useMemo(
    () => new Set(listSymbols.map((entry) => readWatchlistEntry(entry).id)),
    [listSymbols],
  )

  const handleSelect = useCallback(
    (entry: PairEntry) => {
      if (entry.assetClass) {
        setAssetClassMap((prev) => ({
          ...prev,
          [entry.symbol]: entry.assetClass!,
        }))
      }
      // By ref, so a token is saved under its address rather than under a
      // ticker that dozens of other tokens also answer to.
      addToWatchlist(entryToInstrumentRef(entry), [listId])
    },
    [addToWatchlist, listId, setAssetClassMap],
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearchValue('')
      }}
    >
      <PopoverTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            className="-mr-0.5"
            aria-label={t('watchlist.addSymbol')}
            title={t('watchlist.addSymbol')}
          />
        }
      >
        <Plus className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="end">
        <div className="px-3 pb-1 pt-2">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t('watchlist.searchPlaceholder')}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="h-8 pl-7"
              autoFocus
            />
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto py-1">
          <PairSearchResults
            searchValue={searchValue}
            watchedSymbols={listSymbolsSet}
            onSelect={handleSelect}
            maxResults={10}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

// --- Sortable watchlist item ---

type CachedTicker = {
  price: number
  change24h?: number
}

/**
 * The part of a row that moves: the small chart, the price and the day's move.
 *
 * On its own because it is all a new price changes. With the subscription in
 * the row, each one also drew the logo, the name, the button and everything
 * dnd-kit hangs on the row, for thirty rows several times a second.
 */
function WatchlistQuote({
  market,
  symbol,
  priceCache,
  children,
}: {
  market: string
  symbol: string
  priceCache: React.RefObject<Map<string, CachedTicker>>
  /** What stands behind the price. The row's own, so it does not tick. */
  children: ReactNode
}) {
  const { ticker } = useTickerStream({
    market,
    pairKey: symbol,
  })

  // Derived during render (cache fallback covers re-mounts and market
  // switches) — keeping it out of state avoids a second render per tick.
  const cached = priceCache.current?.get(symbol)
  const displayPrice = ticker?.last ?? cached?.price ?? null
  const displayChange = ticker?.change24h ?? cached?.change24h ?? null
  const direction = usePriceTick(ticker?.last)
  const unquoted = useGaveUp(displayPrice == null, `${market}:${symbol}`)

  useEffect(() => {
    if (ticker?.last == null) return

    const prevCached = priceCache.current?.get(symbol)
    priceCache.current?.set(symbol, {
      price: ticker.last,
      ...(ticker.change24h != null
        ? { change24h: ticker.change24h }
        : prevCached?.change24h != null
          ? { change24h: prevCached.change24h }
          : {}),
    })
  }, [ticker?.last, ticker?.change24h, symbol, priceCache])

  return (
    <>
      {/* The first thing to go when the pane is docked narrower than the name
          itself needs. */}
      <MiniPriceChart
        market={market}
        pair={symbol}
        className="hidden h-6 w-full @min-[17rem]/pane:block"
        tone={moveTone(displayChange)}
        {...(ticker?.last != null ? { live: ticker.last } : {})}
      />
      <div className="flex min-w-0 items-center justify-end gap-1.5">
        <div className="min-w-0 text-right font-mono text-[12.5px] leading-[1.3] tabular-nums">
          <p
            className={cn(
              'tick-cell flex items-center justify-end gap-0.5',
              direction === 'up'
                ? 'tick-up text-up'
                : direction === 'down'
                  ? 'tick-down text-down'
                  : undefined,
            )}
          >
            {displayPrice != null ? (
              <>
                <TickArrow direction={direction} />
                {formatPrice(displayPrice)}
              </>
            ) : unquoted ? (
              <span className="text-muted-foreground">--</span>
            ) : (
              <span className="my-0.5 inline-block h-3 w-14 animate-pulse rounded bg-well" />
            )}
          </p>
          <p className="flex items-baseline justify-end gap-1.5">
            {/* Which venue quoted this row. Real information, and the first
                thing to go in a narrow rail: the pair, the price and the day's
                move are what the rail is FOR. */}
            <span className="hidden truncate font-sans text-[11.5px] text-muted-foreground @min-[22rem]/pane:inline">
              {market}
            </span>
            {displayChange != null && (
              <span className={moveClass(displayChange)}>
                {formatMove(displayChange)}
              </span>
            )}
          </p>
        </div>
        {children}
      </div>
    </>
  )
}

// Memoized: rows receive stable props, so list-level re-renders (drag state,
// virtualizer scroll, sibling ticker updates) skip rows whose data didn't
// change. A new price re-renders `WatchlistQuote` and nothing around it.
const SortableWatchlistItem = memo(function SortableWatchlistItem({
  inst,
  listId,
  isActive,
  market,
  priceCache,
  justDraggedRef,
  onRemove,
  onMove,
}: {
  inst: Instrument
  listId: string
  isActive: boolean
  /** Venue this row prices against — already resolved for its asset class. */
  market: string
  priceCache: React.RefObject<Map<string, CachedTicker>>
  justDraggedRef: React.RefObject<boolean>
  onRemove: (target: InstrumentRef, listId: string) => void
  onMove: (symbol: string, by: -1 | 1) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    setNodeRef,
    listeners,
    attributes,
    isDragging,
    transform,
    transition,
  } = useSortable({ id: inst.symbol })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  const handleRemove = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      // By ref: the stored entry for a token is its address, so removing by
      // ticker would leave the row in place.
      onRemove(entryToInstrumentRef(inst), listId)
    },
    [onRemove, inst, listId],
  )

  const handleClick = useCallback(() => {
    if (justDraggedRef.current) return
    void navigate(chartLinkProps(entryToMarketRef(inst, market)))
  }, [justDraggedRef, navigate, inst, market])

  // Rows are focusable (dnd-kit adds tabIndex/role) but divs have no native
  // key activation — wire Enter/Space to open and arrows to move focus.
  const handleRowKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleClick()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (e.altKey) {
          onMove(inst.symbol, e.key === 'ArrowDown' ? 1 : -1)
          return
        }
        const rows = Array.from(
          e.currentTarget
            .closest('[data-watchlist-rows]')
            ?.querySelectorAll<HTMLElement>('[data-watchlist-row]') ?? [],
        )
        const index = rows.indexOf(e.currentTarget)
        rows[e.key === 'ArrowDown' ? index + 1 : index - 1]?.focus()
      }
    },
    [handleClick, inst.symbol, onMove],
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      data-watchlist-row
      data-spark-row
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      onKeyDown={handleRowKeyDown}
      className={cn(
        '-mx-2 grid h-[42px] cursor-pointer grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-chip px-2 outline-hidden transition-colors select-none hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset @min-[17rem]/pane:grid-cols-[26px_minmax(0,1fr)_62px_84px] @min-[22rem]/pane:grid-cols-[26px_minmax(0,1fr)_88px_132px] @min-[34rem]/pane:grid-cols-[26px_minmax(0,1fr)_160px_140px]',
        // The pair on the chart beside this list.
        isActive && 'bg-raised hover:bg-raised',
        isDragging && 'relative z-10 cursor-grabbing bg-float',
      )}
      onClick={handleClick}
    >
      {inst.assetClass === 'prediction' ? (
        <PairLogo
          base={inst.base}
          assetClass={inst.assetClass}
          market={market}
          size="sm"
          className="size-[26px]"
        />
      ) : (
        <PairAvatar
          base={inst.base}
          assetClass={inst.assetClass}
          market={market}
          size="sm"
          className="size-[26px]"
        />
      )}
      <div className="min-w-0">
        <p className="truncate text-[13.5px] leading-tight font-semibold">
          {inst.name || inst.base}
        </p>
        {/* The chain rides along here: a watchlist is the one list that holds
            the same ticker on four chains at once, and two rows both reading
            `WETH-USDC` name different tokens. */}
        <PairSymbol
          symbol={inst.symbol}
          assetClass={inst.assetClass}
          market={market}
          className="text-[11.5px] leading-tight text-muted-foreground"
        />
      </div>
      <WatchlistQuote
        market={market}
        symbol={inst.symbol}
        priceCache={priceCache}
      >
        {/* Unstarring is available from every other surface (the row's own
            chart page, the scanner, the palette), so a narrow rail spends its
            last pixels on the price instead. */}
        <Button
          size="icon-xs"
          variant="ghost"
          className="-mr-1 hidden shrink-0 @min-[22rem]/pane:inline-flex"
          aria-label={t('watchlist.remove', { symbol: inst.symbol })}
          title={t('watchlist.remove', { symbol: inst.symbol })}
          onClick={handleRemove}
        >
          <Star className="size-3.5 fill-current" />
        </Button>
      </WatchlistQuote>
    </div>
  )
})
