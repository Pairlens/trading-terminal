// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Indicators, beside the chart.
 *
 * The list stands next to the candles instead of on top of them, and stays
 * open. Pointing at a row (or walking there with the arrows) draws it on the
 * chart before anything is added, and pressing it keeps it. What is on the
 * chart is a row in its line's own colour.
 *
 * Pointing at a template does the same with a whole set: yours steps aside
 * while you look, and comes back when you leave.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Code, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import { cn } from '@pairlens/ui'

import { useRowValues } from './use-row-values'
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react'
import type {
  FastFinancialChartRef,
  IndicatorInstanceInput,
  IndicatorParams,
  IndicatorType,
} from '@pairlens/fast-financial-charts/types'
import type { IndicatorTemplate } from '@/stores/indicator-templates-store'
import type { NamedIndicator } from '@/lib/indicators/find-indicators'
import { useChartActions } from '@/lib/chart-terminal-context'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'
import { useIndicatorTemplatesStore } from '@/stores/indicator-templates-store'
import { findIndicators } from '@/lib/indicators/find-indicators'
import { getIndicatorDisplayLabel } from '@/lib/indicators/custom-indicator-definitions'
import {
  CATEGORY_KEYS,
  CUSTOM_CATEGORY_KEY,
  INDICATOR_CATALOG,
  buildCustomCatalogEntries,
  entryLabel,
  getCustomIndicatorsVersion,
  subscribeToCustomIndicators,
} from '@/lib/indicators/indicator-catalog'
import {
  formatIndicatorNumber,
  freeHue,
  indicatorChipLabel,
  sameIndicator,
  withHues,
} from '@/lib/indicators/indicator-look'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { toast } from '@/lib/messages'
import { BLANK_SCRIPT } from '@/lib/python/examples'

type Kind = 'templates' | 'active' | 'all' | (typeof CATEGORY_KEYS)[number]
type Where = 'all' | 'overlay' | 'separate'

/** Matches the slide of the panel in `indicators.css`. */
const SLIDE_MS = 300
/** Passing over a row on the way to another one is not pointing at it. */
const POINT_MS = 45
/** After a press the list may move under a still pointer. */
const SETTLE_MS = 160

type IndicatorsPanelProps = {
  open: boolean
  onClose: () => void
  activeIndicators: Array<IndicatorInstanceInput>
  chartRef: RefObject<FastFinancialChartRef | null>
  /** Changes with the candles: venue, pair and timeframe. */
  chartKey: string
  formatPrice: (value: number) => string
  /** Open the settings of one that is on the chart. */
  onSetup: (id: string) => void
  /** In a sheet under a finger: nothing is pointed at, and nothing takes the
      keyboard before it is asked to. */
  phone?: boolean
}

export function IndicatorsPanel({
  open,
  phone = false,
  ...props
}: IndicatorsPanelProps) {
  // Kept from one visit to the next: whoever works through the oscillators
  // finds them again.
  const [kind, setKind] = useState<Kind>('all')
  const [where, setWhere] = useState<Where>('all')
  const [present, setPresent] = useState(open)
  if (open && !present) setPresent(true)

  useEffect(() => {
    if (open || !present) return
    const timer = setTimeout(() => setPresent(false), SLIDE_MS)
    return () => clearTimeout(timer)
  }, [open, present])

  return (
    <div
      className="indicators-slot"
      data-open={open || undefined}
      data-phone={phone || undefined}
    >
      {present ? (
        <Panel
          {...props}
          open={open}
          phone={phone}
          kind={kind}
          setKind={setKind}
          where={where}
          setWhere={setWhere}
        />
      ) : null}
    </div>
  )
}

/** One line of the list: something to add, or something already there. */
type Row = {
  key: string
  name: string
  type: IndicatorType
  params: IndicatorParams
  pane: IndicatorInstanceInput['pane']
  custom: boolean
  /** The one on the chart this row stands for. */
  on: IndicatorInstanceInput | null
  /** Its default form is free, so another one can go on beside it. */
  another: boolean
}

const paramsKey = (type: string, params: IndicatorParams | undefined) =>
  `${type}:${JSON.stringify(params ?? {})}`

function Panel({
  open,
  onClose,
  activeIndicators,
  chartRef,
  chartKey,
  formatPrice,
  onSetup,
  phone,
  kind,
  setKind,
  where,
  setWhere,
}: IndicatorsPanelProps & {
  kind: Kind
  setKind: (kind: Kind) => void
  where: Where
  setWhere: (where: Where) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    addIndicator,
    removeIndicator,
    removeAllIndicators,
    previewIndicators,
    replaceIndicators,
  } = useChartActions()
  const templates = useIndicatorTemplatesStore((s) => s.templates)
  const loadTemplates = useIndicatorTemplatesStore((s) => s.load)
  const saveTemplate = useIndicatorTemplatesStore((s) => s.saveTemplate)
  const deleteTemplate = useIndicatorTemplatesStore((s) => s.deleteTemplate)
  const restoreTemplate = useIndicatorTemplatesStore((s) => s.restoreTemplate)
  const createScript = useIndicatorScriptsStore((s) => s.createScript)

  const [query, setQuery] = useState('')
  const [at, setAt] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const pointing = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressedAt = useRef(0)
  /** What the chart is showing without having been asked to keep it. */
  const showing = useRef<string | null>(null)

  useEffect(() => loadTemplates(), [loadTemplates])
  useEffect(() => {
    if (open && !phone) inputRef.current?.focus({ preventScroll: true })
  }, [open, phone])

  const customVersion = useSyncExternalStore(
    subscribeToCustomIndicators,
    getCustomIndicatorsVersion,
    getCustomIndicatorsVersion,
  )
  const custom = useMemo(() => buildCustomCatalogEntries(), [customVersion])
  const named = useMemo<Array<NamedIndicator>>(
    () =>
      [...INDICATOR_CATALOG, ...custom].map((entry) => ({
        entry,
        name: entryLabel(entry, t),
        kind: t(entry.categoryKey),
      })),
    [custom, t],
  )

  const searching = query.trim() !== ''
  const view: Kind = searching ? 'all' : kind

  const rows = useMemo<Array<Row>>(() => {
    if (view === 'templates') return []
    if (view === 'active') {
      return activeIndicators.map((on, index) => {
        const known = named.find((item) => item.entry.type === on.type)
        return {
          key: on.id ?? `${on.type}-${index}`,
          name: known?.name ?? getIndicatorDisplayLabel(on.type),
          type: on.type,
          params: on.params ?? {},
          pane: on.pane,
          custom: on.type.startsWith('custom:'),
          on,
          another: false,
        }
      })
    }
    const pool = named.filter(
      ({ entry }) =>
        (where === 'all' || entry.pane === where) &&
        (view === 'all' || entry.categoryKey === view),
    )
    return findIndicators(pool, query).map(({ entry, name }) => {
      const mine = activeIndicators.filter((on) => on.type === entry.type)
      const on = mine[mine.length - 1] ?? null
      return {
        key: entry.type,
        name,
        type: entry.type,
        params: entry.defaultParams,
        pane: entry.pane,
        custom: entry.categoryKey === CUSTOM_CATEGORY_KEY,
        on,
        // EMA 50 on the chart and EMA 20 free: both can be there. The same
        // line twice cannot.
        another:
          mine.length > 0 &&
          !mine.some((one) =>
            sameIndicator(one, {
              type: entry.type,
              params: entry.defaultParams,
            }),
          ),
      }
    })
  }, [activeIndicators, named, query, view, where])

  const valueRows = useMemo(
    () =>
      rows.map((row) => {
        const params = row.on?.params ?? row.params
        return { key: paramsKey(row.type, params), type: row.type, params }
      }),
    [rows],
  )
  const { values, look } = useRowValues({
    listRef,
    chartRef,
    rows: valueRows,
    chartKey,
  })

  // ── Drawing before adding ────────────────────────────────────────────

  const stopPointing = () => {
    if (pointing.current) clearTimeout(pointing.current)
    pointing.current = null
  }

  const rest = useCallback(() => {
    if (showing.current === null) return
    showing.current = null
    previewIndicators(null)
  }, [previewIndicators])

  const show = (row: Row | undefined) => {
    if (!row || row.on) return rest()
    if (showing.current === row.key) return
    showing.current = row.key
    previewIndicators({ kind: 'one', indicator: fresh(row) })
  }

  const showTemplate = (template: IndicatorTemplate) => {
    if (showing.current === template.id) return
    showing.current = template.id
    previewIndicators({ kind: 'set', indicators: worn(template) })
  }

  // Whatever is only being looked at goes when the panel does.
  useEffect(() => {
    if (!open) rest()
  }, [open, rest])
  useEffect(
    () => () => {
      if (pointing.current) clearTimeout(pointing.current)
      rest()
    },
    [rest],
  )

  const fresh = (row: Row): IndicatorInstanceInput => ({
    type: row.type,
    seriesId: '',
    params: row.params,
    pane: row.pane,
    color: freeHue(activeIndicators.map((entry) => entry.color)),
  })

  // ── Adding, removing ─────────────────────────────────────────────────

  const put = (row: Row) => {
    pressedAt.current = performance.now()
    stopPointing()
    // The one on show becomes the one that stays.
    showing.current = null
    addIndicator(fresh(row))
    const node = listRef.current?.querySelector(
      `[data-row="${rows.indexOf(row)}"]`,
    )
    if (node && !prefersReducedMotion()) {
      node.animate(
        [
          { clipPath: 'inset(0 100% 0 0 round 10px)' },
          { clipPath: 'inset(0 0 0 0 round 10px)' },
        ],
        { duration: 260, easing: 'cubic-bezier(.3,1,.3,1)' },
      )
    }
  }

  const press = (row: Row) => {
    if (!row.on) return put(row)
    pressedAt.current = performance.now()
    stopPointing()
    rest()
    if (row.on.id) removeIndicator(row.on.id)
    else addIndicator(row.on)
  }

  const wear = (template: IndicatorTemplate) => {
    showing.current = null
    replaceIndicators(worn(template))
  }

  const goTo = (next: Kind) => {
    stopPointing()
    rest()
    setKind(next)
    setQuery('')
    setAt(-1)
    const list = listRef.current
    if (!list) return
    list.scrollTop = 0
    if (!prefersReducedMotion()) {
      list.animate([{ transform: 'translateY(10px)', opacity: 0.2 }, {}], {
        duration: 170,
        easing: 'ease-out',
      })
    }
  }

  const walk = (index: number) => {
    if (rows.length === 0) return
    const next = Math.max(0, Math.min(rows.length - 1, index))
    setAt(next)
    listRef.current
      ?.querySelector(`[data-row="${next}"]`)
      ?.scrollIntoView({ block: 'nearest' })
    show(rows[next])
  }

  const search = (value: string) => {
    setQuery(value)
    stopPointing()
    if (listRef.current) listRef.current.scrollTop = 0
    const first = value.trim() ? 0 : -1
    setAt(first)
    if (first === -1) rest()
  }
  // The first answer is drawn while it is being typed. It is only known once
  // the list has been built for these letters.
  useEffect(() => {
    if (searching) show(rows[0])
    // Only a new search moves the preview, not a new candle or a new colour.
  }, [query])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.target !== inputRef.current) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      walk(at + (event.key === 'ArrowDown' ? 1 : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const row = rows[at < 0 ? 0 : at]
      if (row) press(row)
    }
  }

  const writeOwn = (name?: string) => {
    const script = name ? createScript(name, BLANK_SCRIPT) : undefined
    void navigate({ to: '/indicators', search: { script } })
  }

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const { entry } of named) {
      map.set(entry.categoryKey, (map.get(entry.categoryKey) ?? 0) + 1)
    }
    return map
  }, [named])

  const say = (row: Row): string => {
    const params = row.on?.params ?? row.params
    const value = values.get(paramsKey(row.type, params))
    if (value === null || value === undefined) return ''
    return row.pane === 'overlay'
      ? formatPrice(value)
      : formatIndicatorNumber(value)
  }

  const kindButton = (id: Kind, label: string, count: number, gap = false) => (
    <button
      key={id}
      type="button"
      aria-pressed={!searching && kind === id}
      data-gap={gap || undefined}
      className="indicators-kind"
      onClick={() => goTo(id)}
    >
      {label}
      <span>{count}</span>
    </button>
  )

  return (
    <section
      aria-label={t('chart.toolbar.indicators')}
      className="indicators-panel"
      onKeyDown={onKeyDown}
      // The pane takes the focus on every press, for the chart's plain keys.
      // In here the letters belong to the search.
      onPointerDown={(event) => event.stopPropagation()}
      inert={!open}
    >
      <header className="flex h-[50px] flex-none items-center gap-[9px] pr-2.5 pl-3.5 text-muted-foreground">
        <Search className="size-[17px] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => search(event.target.value)}
          placeholder={t('indicators.searchPlaceholder')}
          aria-label={t('indicators.searchPlaceholder')}
          autoComplete="off"
          spellCheck={false}
          className="h-11 min-w-0 flex-1 bg-transparent font-display text-[20px] font-semibold tracking-[-0.035em] text-foreground outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          aria-label={t('indicators.panel.close')}
          className="flex cursor-pointer rounded-[6px] py-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          onClick={onClose}
        >
          {phone ? <X className="size-[21px]" /> : <Kbd>Esc</Kbd>}
        </button>
      </header>

      <div className="indicators-body">
        <nav
          aria-label={t('indicators.panel.kinds')}
          className="indicators-kinds"
        >
          {kindButton(
            'templates',
            t('indicators.templates.heading'),
            templates.length,
          )}
          {kindButton(
            'active',
            t('indicators.panel.onChart'),
            activeIndicators.length,
          )}
          {kindButton(
            'all',
            t('indicators.picker.filterAll'),
            named.length,
            true,
          )}
          {CATEGORY_KEYS.map((key) =>
            kindButton(key, t(key), counts.get(key) ?? 0),
          )}
        </nav>

        <div
          ref={listRef}
          role={view === 'templates' ? undefined : 'listbox'}
          aria-multiselectable={view === 'templates' ? undefined : true}
          aria-label={t('chart.toolbar.indicators')}
          className="indicators-list"
          onScroll={look}
          onPointerLeave={() => {
            stopPointing()
            rest()
            setAt(-1)
          }}
        >
          {view === 'templates' ? (
            templates.length === 0 ? (
              <Empty>{t('indicators.templates.empty')}</Empty>
            ) : (
              [...templates].reverse().map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onShow={() => {
                    if (!phone) showTemplate(template)
                  }}
                  onRest={rest}
                  onWear={() => wear(template)}
                  onDelete={() => {
                    rest()
                    deleteTemplate(template.id)
                    toast.info(
                      t('indicators.templates.deleted', {
                        name: template.name,
                      }),
                      {
                        action: {
                          label: t('messages.undo'),
                          onClick: () => restoreTemplate(template),
                        },
                      },
                    )
                  }}
                />
              ))
            )
          ) : rows.length === 0 ? (
            view === 'active' ? (
              <Empty>{t('indicators.panel.empty')}</Empty>
            ) : (
              <Empty>
                {t('indicators.noResults')}
                {searching && !phone ? (
                  <button
                    type="button"
                    className="indicators-link mt-2.5 -ml-2"
                    onClick={() => writeOwn(query.trim())}
                  >
                    <Code className="size-4" />
                    {t('indicators.panel.writeNamed', { name: query.trim() })}
                  </button>
                ) : null}
              </Empty>
            )
          ) : (
            rows.map((row, index) => (
              <IndicatorRow
                key={row.key}
                index={index}
                row={row}
                value={say(row)}
                needle={query.trim()}
                current={index === at}
                onPoint={() => {
                  if (phone) return
                  if (performance.now() - pressedAt.current < SETTLE_MS) return
                  if (index === at) return
                  setAt(index)
                  stopPointing()
                  pointing.current = setTimeout(() => show(row), POINT_MS)
                }}
                onPress={() => press(row)}
                onAnother={() => put(row)}
                onSetup={() => {
                  if (row.on?.id) onSetup(row.on.id)
                }}
              />
            ))
          )}
        </div>
      </div>

      <Foot
        view={view}
        empty={activeIndicators.length === 0}
        where={where}
        onWhere={(next) => {
          setWhere(next)
          setAt(-1)
          if (kind === 'active' || kind === 'templates') setKind('all')
        }}
        // The workbench needs a computer.
        onWrite={phone ? undefined : () => writeOwn()}
        onClear={removeAllIndicators}
        onKeep={() => goTo('templates')}
        onSave={(name) => {
          saveTemplate(
            name,
            activeIndicators.map((entry) => ({
              type: entry.type,
              params: entry.params ?? {},
              pane: entry.pane,
              color: entry.color,
            })),
          )
          if (listRef.current) listRef.current.scrollTop = 0
        }}
      />
    </section>
  )
}

/** A template as something the chart can draw. */
function worn(template: IndicatorTemplate): Array<IndicatorInstanceInput> {
  return withHues(
    template.indicators.map((entry) => ({
      type: entry.type as IndicatorType,
      seriesId: '',
      params: entry.params,
      pane: entry.pane,
      color: entry.color,
    })),
  )
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 py-3.5 text-[13px] leading-[1.45] text-muted-foreground">
      {children}
    </div>
  )
}

/** The letters that were typed, underlined where they are in the name. */
function Found({ name, needle }: { name: string; needle: string }) {
  const start = needle ? name.toLowerCase().indexOf(needle.toLowerCase()) : -1
  if (start < 0) return name
  const end = start + needle.length
  return (
    <>
      {name.slice(0, start)}
      <mark>{name.slice(start, end)}</mark>
      {name.slice(end)}
    </>
  )
}

function IndicatorRow({
  index,
  row,
  value,
  needle,
  current,
  onPoint,
  onPress,
  onAnother,
  onSetup,
}: {
  index: number
  row: Row
  value: string
  needle: string
  current: boolean
  onPoint: () => void
  onPress: () => void
  onAnother: () => void
  onSetup: () => void
}) {
  const { t } = useTranslation()
  const on = row.on !== null
  return (
    <div
      role="option"
      aria-selected={on}
      data-row={index}
      data-on={on || undefined}
      data-at={current || undefined}
      className="indicators-row"
      style={
        on
          ? ({ '--line': row.on?.color ?? 'var(--raised)' } as CSSProperties)
          : undefined
      }
      onPointerMove={onPoint}
      // Pressing one leaves the hand on the search, ready for the next.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      <span className="indicators-row-name">
        <Found name={row.name} needle={needle} />
        {row.custom ? <em>{t('indicators.panel.yours')}</em> : null}
      </span>
      <span className="indicators-row-value">{value}</span>
      {on ? (
        <span className="indicators-row-tools">
          {row.another ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label={t('indicators.panel.another', { name: row.name })}
              title={t('indicators.panel.another', { name: row.name })}
              onClick={(event) => {
                event.stopPropagation()
                onAnother()
              }}
            >
              <Plus />
            </button>
          ) : null}
          <button
            type="button"
            tabIndex={-1}
            aria-label={t('indicators.settings.edit', { type: row.name })}
            title={t('indicators.settings.edit', { type: row.name })}
            onClick={(event) => {
              event.stopPropagation()
              onSetup()
            }}
          >
            <SlidersHorizontal />
          </button>
        </span>
      ) : null}
      <span aria-hidden className="indicators-row-mark">
        {on ? <X /> : <Plus />}
      </span>
    </div>
  )
}

function TemplateCard({
  template,
  onShow,
  onRest,
  onWear,
  onDelete,
}: {
  template: IndicatorTemplate
  onShow: () => void
  onRest: () => void
  onWear: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      className="indicators-template group/template"
      onPointerMove={onShow}
      onPointerLeave={onRest}
    >
      <button
        type="button"
        className="indicators-template-face"
        aria-label={t('indicators.templates.apply', { name: template.name })}
        onFocus={onShow}
        onBlur={onRest}
        onClick={onWear}
      >
        <b>{template.name}</b>
        <span>
          {worn(template).map((entry, index) => (
            <i key={index} style={{ backgroundColor: entry.color }}>
              {indicatorChipLabel(entry.type, entry.params)}
            </i>
          ))}
        </span>
      </button>
      <button
        type="button"
        aria-label={t('indicators.templates.delete')}
        className="absolute top-2 right-2 cursor-pointer rounded-[7px] p-1 text-muted-foreground opacity-0 group-hover/template:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden pointer-coarse:opacity-100"
        onClick={onDelete}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  )
}

function Foot({
  view,
  empty,
  where,
  onWhere,
  onWrite,
  onClear,
  onKeep,
  onSave,
}: {
  view: Kind
  empty: boolean
  where: Where
  onWhere: (where: Where) => void
  onWrite?: () => void
  onClear: () => void
  onKeep: () => void
  onSave: (name: string) => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState('')

  if (view === 'templates' || view === 'active') {
    if (empty) return null
    if (view === 'active') {
      return (
        <footer className="indicators-foot">
          <button type="button" className="indicators-link" onClick={onClear}>
            {t('indicators.picker.clearAll')}
          </button>
          <button
            type="button"
            className="indicators-link ml-auto"
            onClick={onKeep}
          >
            {t('indicators.templates.saveAs')}
          </button>
        </footer>
      )
    }
    return (
      <footer className="indicators-foot">
        <form
          className="flex w-full gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            if (!name.trim()) return
            onSave(name.trim())
            setName('')
          }}
        >
          <input
            type="text"
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('indicators.templates.namePlaceholder')}
            aria-label={t('indicators.templates.namePlaceholder')}
            className="h-[34px] min-w-0 flex-1 rounded-chip bg-key px-3 text-[14px] font-medium text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="h-[34px] cursor-pointer rounded-chip bg-solid px-[13px] text-[13px] font-semibold text-solid-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-default disabled:opacity-50"
          >
            {t('indicators.templates.saveCurrent')}
          </button>
        </form>
      </footer>
    )
  }

  const places: Array<[Where, string]> = [
    ['all', t('indicators.picker.filterAll')],
    ['overlay', t('indicators.picker.filterOverlay')],
    ['separate', t('indicators.picker.filterSeparate')],
  ]
  return (
    <footer className="indicators-foot">
      <div
        role="group"
        aria-label={t('indicators.panel.where')}
        className="flex gap-0.5"
      >
        {places.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={where === id}
            className={cn(
              'h-7 cursor-pointer rounded-pick px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
              where === id && 'bg-key text-foreground',
            )}
            onClick={() => onWhere(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {onWrite ? (
        <button
          type="button"
          className="indicators-link indicators-write relative ml-auto"
          title={t('indicators.panel.write')}
          onClick={onWrite}
        >
          <Code className="size-4" />
          <span>{t('indicators.panel.write')}</span>
        </button>
      ) : null}
    </footer>
  )
}
