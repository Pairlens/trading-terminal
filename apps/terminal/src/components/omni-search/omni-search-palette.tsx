// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Search everything (⌘K): one list, and beside it what the current row is.
 *
 * The keyboard never leaves the input. The rows are drawn around it as a
 * listbox it points into, and every other control of the window is reachable
 * by a key that works while typing.
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { ArrowDown, ArrowUp, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { parseMarketRefPath } from '@pairlens/shared/market-ref'
import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import { ResultBlock } from './result-block'
import { resultColor } from './result-look'
import { lateBelow, placeResults } from './search-layout'
import { SearchList } from './search-list'
import { foldBack, growOut, hop, pour, takeOff } from './search-motion'
import { SearchSeek } from './search-seek'
import { SearchTail, tailState } from './search-tail'
import { useOmniSearchResults } from './use-omni-search-results'
import { useOpenResult, useRecentActionIds } from './use-open-result'
import { useSearchPrices } from './use-search-prices'
import type { OmniSearchCategory } from './omni-search-types'
import type { SearchResult } from './result-look'
import type { PlacedRow, SearchGroup } from './search-layout'
import { DesktopDownloadDialog } from '@/components/feedback/desktop-download-dialog'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { track } from '@/lib/analytics-events'

type OmniSearchPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const TABS: Array<OmniSearchCategory> = [
  'all',
  'pairs',
  'markets',
  'pages',
  'workspaces',
  'workflows',
  'notifications',
  'indicators',
  'panes',
  'plugins',
  'actions',
]

type Scope = 'actions' | 'pairs' | 'panes'

/** Typed first, these ask for one kind of thing, as they do in VS Code. */
const SCOPES: Array<{ key: string; scope: Scope; color: string }> = [
  { key: '>', scope: 'actions', color: 'var(--cream)' },
  { key: '#', scope: 'pairs', color: 'var(--field-gold)' },
  { key: '@', scope: 'panes', color: 'var(--field-iris)' },
]

/** Long enough to see what was found before it opens by itself. */
const EAGER_MS = 420
/** Themes are walked past quickly; one is worn when the row holds still. */
const TRY_THEME_MS = 90

export function OmniSearchPalette({
  open,
  onOpenChange,
}: OmniSearchPaletteProps) {
  const [getDesktop, setGetDesktop] = useState(false)
  const winRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [tryingTheme, setTryingTheme] = useState(false)

  useEffect(() => {
    if (open) track('command_palette_opened')
  }, [open])

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) foldBack(winRef.current)
          onOpenChange(next)
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop
            className={cn(
              'search-veil fixed inset-0 z-50 transition-colors duration-200',
              // A theme being tried has to be seen, not guessed at.
              tryingTheme ? 'bg-background/22' : 'bg-background/70',
            )}
          />
          <Dialog.Popup
            ref={winRef}
            initialFocus={inputRef}
            className="fixed top-16 left-1/2 z-50 w-[min(980px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-[26px] bg-popover text-foreground outline-none max-[900px]:top-4"
          >
            <SearchWindow
              winRef={winRef}
              inputRef={inputRef}
              onClose={() => onOpenChange(false)}
              onGetDesktop={() => setGetDesktop(true)}
              onTryingTheme={setTryingTheme}
            />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      <DesktopDownloadDialog
        open={getDesktop}
        onOpenChange={setGetDesktop}
        scene="venues"
      />
    </>
  )
}

function SearchWindow({
  winRef,
  inputRef,
  onClose,
  onGetDesktop,
  onTryingTheme,
}: {
  winRef: React.RefObject<HTMLDivElement | null>
  inputRef: React.RefObject<HTMLInputElement | null>
  /** Gone at once: whatever moves after it has already been set off. */
  onClose: () => void
  onGetDesktop: () => void
  onTryingTheme: (trying: boolean) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState('')
  const [scope, setScope] = useState<Scope | null>(null)
  const [tab, setTab] = useState<OmniSearchCategory>('all')
  const [chosen, setChosen] = useState<string | null>(null)
  const [moved, setMoved] = useState<'key' | 'pointer' | null>(null)
  const [eager, setEager] = useState(false)
  // The chart behind the window does not change while the window is open.
  const [here] = useState(() => parseMarketRefPath(window.location.pathname))

  const [recentActionIds] = useRecentActionIds()
  const category = scope ?? tab
  const { groups, categoryCounts, sources, retryFailed, isPairSearch } =
    useOmniSearchResults(text, category, recentActionIds)
  const prices = useSearchPrices()
  const openResult = useOpenResult()

  const query = text.trim()
  const isWaiting =
    isPairSearch && sources.some((source) => source.status === 'waiting')
  const seeking = groups.length === 0 && isWaiting

  const layout = useMemo(() => {
    const listed: Array<SearchGroup> =
      groups.length > 0 || isWaiting || !query
        ? groups
        : [
            {
              label: t('search.noResults'),
              results: [{ type: 'ask', text: query }],
            },
          ]
    return placeResults(listed)
  }, [groups, isWaiting, query, t])

  const current =
    layout.rows.find((row) => row.key === chosen) ?? layout.rows.at(0)

  /** A new list starts at its first row, and at its top. */
  const restart = () => {
    setChosen(null)
    setMoved(null)
    setEager(false)
  }

  const blockRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // ── What is found further down ───────────────────────────────────
  const [fold, setFold] = useState(Infinity)
  const readFold = useCallback(() => {
    const list = listRef.current
    // In whole rows, so a scroll does not render the window on every frame.
    if (list) {
      setFold(Math.round((list.scrollTop + list.clientHeight - 40) / 23) * 23)
    }
  }, [])
  useLayoutEffect(readFold, [layout, readFold])
  const below = useMemo(() => lateBelow(layout, fold), [layout, fold])
  const tail = seeking
    ? null
    : tailState({
        online: prices.online,
        pricedAt: prices.pricedAt,
        sources: isPairSearch ? sources : [],
        below,
      })

  // ── Opening one ──────────────────────────────────────────────────
  const pick = useCallback(
    (result: SearchResult) => {
      if (result.type === 'market') {
        if (result.isActive) {
          foldBack(winRef.current)
          onClose()
          return
        }
        if (result.desktopOnly) {
          onClose()
          onGetDesktop()
          return
        }
      }
      const land = takeOff(winRef.current, resultColor(result))
      onClose()
      land(openResult(result))
    },
    [winRef, onClose, onGetDesktop, openResult],
  )

  const enter = () => {
    if (current) pick(current.result)
    else if (seeking) setEager((on) => !on)
  }

  // Enter was pressed before there was anything: open the first one found.
  const first = layout.rows.at(0)
  const firstFound = first && first.result.type !== 'ask' ? first.key : null
  useEffect(() => {
    if (!eager || !firstFound) return
    const timer = setTimeout(() => {
      const row = layout.rows.find((r) => r.key === firstFound)
      if (row) pick(row.result)
    }, EAGER_MS)
    return () => clearTimeout(timer)
  }, [eager, firstFound, layout, pick])

  // ── Trying a theme on ────────────────────────────────────────────
  const { tryTheme } = useThemePluginContext()
  const theme =
    current?.result.type === 'action' ? current.result.theme : undefined
  const themeId = theme ? theme.id : undefined
  useEffect(() => {
    onTryingTheme(themeId !== undefined)
    const timer = setTimeout(() => tryTheme(themeId), TRY_THEME_MS)
    return () => clearTimeout(timer)
  }, [themeId, tryTheme, onTryingTheme])
  useEffect(
    () => () => {
      tryTheme(undefined)
      onTryingTheme(false)
    },
    [tryTheme, onTryingTheme],
  )

  // ── Keys ─────────────────────────────────────────────────────────
  const tabs = TABS.filter(
    (key) => key === 'all' || key === category || categoryCounts[key] > 0,
  )
  const chooseTab = (key: OmniSearchCategory) => {
    setScope(null)
    setTab(key)
    restart()
  }
  const chooseScope = (next: Scope | null) => {
    setScope(next)
    setTab('all')
    restart()
  }
  const go = (row: PlacedRow | undefined) => {
    if (!row) return
    setChosen(row.key)
    setMoved('key')
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault()
        const { rows } = layout
        if (rows.length === 0) return
        const step = event.key === 'ArrowDown' ? 1 : -1
        const at = rows.findIndex((row) => row.key === current?.key)
        go(rows[(at + step + rows.length) % rows.length])
        return
      }
      case 'Tab': {
        event.preventDefault()
        const step = event.shiftKey ? -1 : 1
        const at = tabs.indexOf(category)
        chooseTab(tabs[(at + step + tabs.length) % tabs.length])
        return
      }
      case 'Enter':
        event.preventDefault()
        enter()
        return
      case 'Backspace':
        if (scope && !text) {
          event.preventDefault()
          chooseScope(null)
        }
    }
  }

  const onType = (value: string) => {
    const typed = scope
      ? undefined
      : SCOPES.find(({ key }) => value.startsWith(key))
    if (typed) {
      chooseScope(typed.scope)
      setText(value.slice(1).trimStart())
      return
    }
    setText(value)
    restart()
  }

  // ── Movement ─────────────────────────────────────────────────────
  useLayoutEffect(
    () => (winRef.current ? growOut(winRef.current) : undefined),
    [winRef],
  )

  // The panel that was looking, as it stood when the first answer came.
  const sought = useRef<{ ghost: HTMLElement; width: number } | null>(null)
  const keepSeek = useCallback((ghost: HTMLElement) => {
    const block = blockRef.current
    if (block) sought.current = { ghost, width: block.offsetWidth }
  }, [])
  const answerer = layout.headings.at(0)?.group.source
  const color = current ? resultColor(current.result) : undefined
  useLayoutEffect(() => {
    const last = sought.current
    const block = blockRef.current
    sought.current = null
    if (!last || !block || seeking || !color || !answerer) return
    last.ghost.style.width = `${last.width}px`
    const asked = [...last.ghost.querySelectorAll('[data-seek-logo]')]
    const at = asked.findIndex(
      (node) => node.getAttribute('data-seek-logo') === answerer,
    )
    // The logos stand in a grid at the right end of the panel.
    const columns = asked.length < 3 ? 1 : asked.length < 6 ? 3 : 4
    pour(
      block,
      last.ghost,
      {
        x:
          last.width -
          490 +
          ((Math.max(0, at) % columns) + 0.5) * (470 / columns),
        y: block.offsetHeight / 2 - 40,
      },
      last.width,
      color,
    )
  }, [seeking, color, answerer])

  // Where the logos of the last line stood before this render.
  const logos = useRef(new Map<string, { node: Element; box: DOMRect }>())
  const headed = useRef(new Set<string>())
  useLayoutEffect(() => {
    const win = winRef.current
    if (!win) return
    const headings = new Set<string>()
    for (const node of win.querySelectorAll<HTMLElement>(
      '[data-heading-logo]',
    )) {
      const source = node.dataset['headingLogo'] ?? ''
      headings.add(source)
      const from = logos.current.get(source)
      const list = listRef.current?.getBoundingClientRect()
      const seen = list && node.getBoundingClientRect().top < list.bottom - 48
      if (from && seen && !headed.current.has(source)) {
        hop(from.node, from.box, node)
      }
    }
    headed.current = headings
    logos.current = new Map(
      [...win.querySelectorAll('[data-tail-logo]')].map((node) => [
        node.getAttribute('data-tail-logo') ?? '',
        { node, box: node.getBoundingClientRect() },
      ]),
    )
  }, [layout, tail?.kind, winRef])

  const listId = `${id}-list`
  const active = current ? layout.rows.indexOf(current) : -1
  const pill = SCOPES.find((entry) => entry.scope === scope)

  return (
    // The input keeps the focus wherever the window is clicked.
    <div
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.target === inputRef.current) return
        event.preventDefault()
        inputRef.current?.focus({ preventScroll: true })
      }}
    >
      <Dialog.Title className="sr-only">{t('search.omniTitle')}</Dialog.Title>
      <Dialog.Description className="sr-only">
        {t('search.omniDescription')}
      </Dialog.Description>

      <div className="flex h-20 items-center gap-3.5 pr-5 pl-[26px]">
        <Search
          aria-hidden
          className="size-[26px] shrink-0 text-muted-foreground"
        />
        {pill && (
          <span
            key={pill.key}
            className="search-scope flex h-[38px] shrink-0 items-center rounded-xl px-3.5 font-display text-[21px] leading-none font-semibold tracking-[-0.035em] text-ink"
            style={{ background: pill.color }}
          >
            {t(`search.categories.${pill.scope}`)}
          </span>
        )}
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => onType(event.target.value)}
          role="combobox"
          aria-expanded
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={
            active >= 0 ? `${listId}-${active}` : undefined
          }
          aria-label={t('search.omniPlaceholder')}
          placeholder={t(
            pill ? `search.scope.${pill.scope}` : 'search.omniPlaceholder',
          )}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="h-14 min-w-0 flex-1 bg-transparent font-display text-[34px] leading-[56px] font-semibold tracking-[-0.045em] caret-field-gold outline-none placeholder:text-muted-foreground/75 max-[900px]:text-[24px]"
        />
        <Dialog.Close
          tabIndex={-1}
          aria-label={t('search.footer.close')}
          className="cursor-pointer px-1.5 py-2 [&:active_kbd]:translate-y-0.5"
        >
          <Kbd>Esc</Kbd>
        </Dialog.Close>
      </div>

      <div
        role="tablist"
        aria-label={t('search.kinds')}
        className="no-scrollbar flex h-[42px] gap-0.5 overflow-x-auto px-4"
      >
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            tabIndex={-1}
            aria-selected={key === category}
            onClick={() => chooseTab(key)}
            className="flex h-8 shrink-0 cursor-pointer items-center gap-[7px] rounded-chip px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground aria-selected:bg-key aria-selected:text-foreground"
          >
            {t(`search.categories.${key}`)}
            {query && categoryCounts[key] > 0 && (
              <span className="font-mono text-[11.5px] opacity-80">
                {categoryCounts[key]}
              </span>
            )}
          </button>
        ))}
      </div>

      <div
        className="search-body grid px-3"
        data-seeking={seeking || undefined}
      >
        <SearchList
          id={listId}
          layout={layout}
          current={current}
          query={query}
          prices={prices}
          listKey={`${category}\n${text}`}
          moved={moved}
          tail={
            tail && (
              <SearchTail
                state={tail}
                onRetry={retryFailed}
                onMore={() => go(below.next)}
              />
            )
          }
          blockRef={blockRef}
          listRef={listRef}
          onPoint={(row) => {
            setChosen(row.key)
            setMoved('pointer')
          }}
          onOpen={(row) => pick(row.result)}
          onSeeAll={chooseTab}
          onScroll={readFold}
        />
        <div
          ref={blockRef}
          className={cn(
            'search-block relative z-[1] min-w-0 overflow-hidden text-ink',
            seeking && 'bg-raised',
          )}
          style={color ? { background: color } : undefined}
        >
          {seeking ? (
            <SearchSeek
              query={query}
              sources={sources}
              eager={eager}
              onEnter={enter}
              onLeave={keepSeek}
            />
          ) : (
            current && (
              <ResultBlock
                key={current.key}
                result={current.result}
                prices={prices}
                here={here}
                onOpen={enter}
              />
            )
          )}
        </div>
      </div>

      <footer className="flex h-[46px] items-center gap-[18px] px-[22px] text-[12.5px] text-muted-foreground max-[900px]:hidden">
        <Hint keys={[<ArrowUp key="up" />, <ArrowDown key="down" />]}>
          {t('search.footer.navigate')}
        </Hint>
        <Hint keys={['Enter']}>{t('search.footer.open')}</Hint>
        <Hint keys={['Tab']}>{t('search.footer.switchTab')}</Hint>
        <span className="flex-1" />
        {SCOPES.map(({ key, scope: asked }) => (
          <button
            key={key}
            type="button"
            tabIndex={-1}
            onClick={() => {
              setText('')
              chooseScope(scope === asked ? null : asked)
            }}
            className="cursor-pointer hover:text-foreground"
          >
            <Hint keys={[key]}>{t(`search.footer.${asked}`)}</Hint>
          </button>
        ))}
      </footer>
    </div>
  )
}

function Hint({
  keys,
  children,
}: {
  keys: Array<React.ReactNode>
  children: React.ReactNode
}) {
  return (
    <span className="flex items-center gap-[7px]">
      <span className="flex gap-[3px]">
        {keys.map((key, i) => (
          <Kbd key={i}>{key}</Kbd>
        ))}
      </span>
      {children}
    </span>
  )
}
