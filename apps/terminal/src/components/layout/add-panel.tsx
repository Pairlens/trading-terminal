// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Add panel": the list a new panel comes out of.
 *
 * Drag one out onto the board, or click it and it stays in your hand until you
 * click a place. The one you point at is drawn beside the list as the board
 * would draw it (see `pane-preview.tsx` for why a schematic rather than a
 * screenshot), with what it needs before it can show anything and the plugin
 * it came from, so nobody has to add a Funding Belt to find out what one is.
 *
 * On desktop the list opens with websites, each a panel of its own: nobody
 * thinks "a Web panel, and then X in it".
 *
 * Keyboard first: the search has the focus, the arrows walk the list, Enter
 * takes the panel, and then the arrows walk the board.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  CircleDot,
  Crown,
  GripVertical,
  Link2,
  Monitor,
  MonitorDown,
  Puzzle,
  Search,
  Wallet,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import { PanePreview, resolvePreviewArchetype } from './pane-preview'
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import type { PanePickerEntry, PaneRequirement } from '@/lib/layout/pane-picker'
import type { SiteId } from '@/lib/web-panel/sites'
import { OS_ICON } from '@/components/feedback/os-icons'
import { SiteLogo } from '@/components/web-panel/site-logo'
import { useWebsitesToAdd } from '@/components/web-panel/websites-to-add'
import { PANE_CATEGORIES } from '@/lib/layout/pane-categories'
import { canAddPane, isOnePerBoard } from '@/lib/layout/reducer'
import { detectOs } from '@/lib/desktop-download'
import { getPaneIcon } from '@/lib/layout/pane-icons'
import { isStandalone } from '@/lib/platform'
import {
  paneRequirements,
  rankPanes,
  requirementKey,
} from '@/lib/layout/pane-picker'
import { track } from '@/lib/analytics-events'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'
import { useLayout } from '@/lib/layout/context'
import { useLocalized } from '@/lib/plugin-text'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { usePluginManager } from '@/lib/pairlens-provider'
import { useWorkspace } from '@/lib/layout/workspace-context'

type Point = { x: number; y: number }

/** What a panel starts with, like the website of a Web panel. */
type Overrides = PanePickerEntry['overrides']

type AddPanelProps = {
  /** Taken with a click or Enter. `at` is where the pointer was, if it was. */
  onTake: (type: string, at: Point | null, overrides?: Overrides) => void
  /** Pulled out of the list. Without it, a row can only be clicked. */
  onDrag?: (type: string, at: Point, overrides?: Overrides) => void
  children?: ReactNode
}

/** Every panel the installed plugins bring, in the order they list them. */
function usePanels(): Array<PanePickerEntry> {
  const { t } = useTranslation()
  const { localizedText, pluginTitle } = useLocalized()
  const registry = usePaneRegistry()
  const pluginManager = usePluginManager()
  const defs = registry.getDefinitions()

  return useMemo(() => {
    const sourceOf = (type: string): string => {
      const pluginId = registry.getPluginForPane(type)
      if (!pluginId) return ''
      const instance = pluginManager
        .getInstalledPlugins()
        .find((plugin) => plugin.manifest.id === pluginId)
      return instance ? pluginTitle(instance.manifest) : pluginId
    }
    return PANE_CATEGORIES.flatMap((category) =>
      Object.entries(defs)
        .filter(
          ([, def]) => def.category === category.id && def.unlisted !== true,
        )
        .map(([type, def]) => ({
          type,
          def,
          // Ours are in the catalog, everyone else's in their manifest.
          label: t(def.labelKey, {
            defaultValue: localizedText(def.label) ?? type,
          }),
          description: def.descriptionKey
            ? t(def.descriptionKey, {
                defaultValue: localizedText(def.description) ?? '',
              })
            : (localizedText(def.description) ?? ''),
          categoryLabel: t(category.labelKey),
          sourceLabel: sourceOf(type),
        })),
    )
  }, [defs, registry, pluginManager, pluginTitle, localizedText, t])
}

/** Several websites are one type of panel, so a row goes by both. */
const keyOf = (entry: PanePickerEntry) =>
  entry.overrides ? `${entry.type}:${entry.label}` : entry.type

const siteOf = (entry: PanePickerEntry) =>
  entry.overrides?.site as SiteId | undefined

/** What the download window starts with, for a panel only the app has. */
const sceneOf = (entry: PanePickerEntry) =>
  entry.type === 'web' ? 'web' : undefined

/** Why a panel cannot be added right now, if it cannot. */
type Blocked = 'there' | 'desktop' | null

export function AddPanel({ onTake, onDrag, children }: AddPanelProps) {
  const { t } = useTranslation()
  const { layout } = useLayout()
  const workspace = useWorkspace()
  const defs = usePaneRegistry().getDefinitions()
  const panels = usePanels()
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)

  const asked = useDeferredValue(search)
  const searching = asked.trim().length > 0
  const web = panels.find((entry) => entry.type === 'web')
  const websites = useWebsitesToAdd(web, asked)
  const found = useMemo(() => {
    const sites = websites?.sites ?? []
    if (searching) {
      const typed = websites?.typed ? [websites.typed] : []
      return [...typed, ...rankPanes([...sites, ...panels], asked)]
    }
    // The panel the sites come in is the last of them: any other address.
    return web && websites
      ? [...sites, web, ...panels.filter((entry) => entry !== web)]
      : panels
  }, [panels, web, websites, searching, asked])
  // By category while you browse, by how well it matches while you search.
  const groups = searching
    ? [{ id: 'found', label: null, entries: found }]
    : PANE_CATEGORIES.map((category) => ({
        id: category.id,
        label: t(category.labelKey),
        entries: found.filter(
          (entry) =>
            entry.def.category === category.id &&
            !(websites && entry.type === 'web'),
        ),
      })).filter((group) => group.entries.length > 0)

  const blockOf = (entry: PanePickerEntry): Blocked =>
    entry.def.requiresDesktop && !isStandalone
      ? 'desktop'
      : canAddPane(entry.type, defs, workspace, layout)
        ? null
        : 'there'

  const current =
    found.find((entry) => keyOf(entry) === chosen) ??
    (searching ? found.at(0) : undefined)

  /**
   * The arrows scroll the list, and scrolling puts another row under a resting
   * pointer. Only a pointer that moved gets to choose.
   */
  const reveal = (key: string) =>
    list.current
      ?.querySelector(`[data-panel="${CSS.escape(key)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  useEffect(() => {
    list.current?.scrollTo({ top: 0 })
  }, [asked])

  const committed = (entry: PanePickerEntry) =>
    track('panel_picker_committed', {
      pane_type: entry.type,
      searched: searching,
      rank: found.indexOf(entry),
    })

  const getDesktop = useDesktopCtaStore((s) => s.open)

  const take = (entry: PanePickerEntry | undefined, at: Point | null) => {
    if (!entry) return
    const blocked = blockOf(entry)
    if (blocked === 'desktop') getDesktop(sceneOf(entry))
    if (blocked) return
    committed(entry)
    onTake(entry.type, at, entry.overrides)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      take(current, null)
      return
    }
    const step =
      event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step || found.length === 0) return
    event.preventDefault()
    const at = current ? found.indexOf(current) + step : 0
    const next = found[Math.max(0, Math.min(at, found.length - 1))]
    setChosen(keyOf(next))
    reveal(keyOf(next))
  }

  /** A press on a row is a drag once it has moved, and a click if it has not. */
  const press = (entry: PanePickerEntry) => (event: PointerEvent) => {
    if (event.button !== 0 || blockOf(entry) || !onDrag) return
    const { clientX, clientY } = event
    const quit = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', quit)
      window.removeEventListener('pointercancel', quit)
    }
    const move = (e: globalThis.PointerEvent) => {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 6) return
      quit()
      committed(entry)
      onDrag(entry.type, { x: e.clientX, y: e.clientY }, entry.overrides)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', quit)
    window.addEventListener('pointercancel', quit)
  }

  const websitesTitle = websites?.name
    ? t('addPaneDialog.websitesNextTo', { name: websites.name })
    : t('addPaneDialog.websites')

  /** What every choice in the list does, whatever it looks like. */
  const option = (entry: PanePickerEntry) => {
    const key = keyOf(entry)
    return {
      key,
      type: 'button',
      role: 'option',
      id: `add-panel-${key}`,
      'data-panel': key,
      'aria-selected': current !== undefined && keyOf(current) === key,
      'aria-disabled': blockOf(entry) === 'there',
      tabIndex: -1,
      onPointerMove: () => {
        if (chosen !== key) setChosen(key)
      },
      onPointerDown: press(entry),
      onClick: (event: MouseEvent) =>
        take(entry, { x: event.clientX, y: event.clientY }),
    } as const
  }

  const row = (entry: PanePickerEntry) => {
    const Icon = getPaneIcon(entry.def.icon)
    const site = siteOf(entry)
    const blocked = blockOf(entry)
    const { key, ...props } = option(entry)
    return (
      <button
        key={key}
        {...props}
        className={cn(
          'group/panel flex h-[46px] w-full items-center gap-[11px] rounded-chip pr-2 pl-2.5 text-left',
          props['aria-selected'] && 'bg-raised',
          blocked === 'there'
            ? 'cursor-default'
            : onDrag && !blocked
              ? 'cursor-grab touch-none'
              : 'cursor-pointer',
        )}
      >
        {site ? (
          <SiteLogo site={site} className="size-[18px]" />
        ) : (
          <Icon
            className={cn(
              'size-[18px] shrink-0 text-muted-foreground',
              blocked === 'there' && 'opacity-50',
            )}
          />
        )}
        <span
          className={cn('min-w-0 flex-1', blocked === 'there' && 'opacity-60')}
        >
          <span className="block truncate text-[13.5px] leading-[1.25] font-medium">
            {entry.label}
          </span>
          <span className="block truncate text-xs leading-[1.3] text-muted-foreground">
            {blocked === 'there'
              ? t('addPaneDialog.alreadyOnBoard')
              : blocked === 'desktop'
                ? t('addPaneDialog.desktopOnlyDetail')
                : entry.description}
          </span>
        </span>
        {onDrag && !blocked && (
          <GripVertical className="size-[15px] shrink-0 text-muted-foreground" />
        )}
        {blocked === 'desktop' && (
          <MonitorDown className="mr-0.5 size-4 shrink-0 text-muted-foreground group-hover/panel:text-foreground" />
        )}
      </button>
    )
  }

  return (
    <div
      className="flex max-h-[inherit] items-start gap-2"
      onKeyDown={onKeyDown}
    >
      {current && <PanelCard entry={current} blocked={blockOf(current)} />}
      <div className="flex max-h-[inherit] w-[336px] flex-col rounded-2xl bg-popover pt-4 pb-2 shadow-xl">
        <h2 className="px-[18px] font-display text-[25px] leading-none font-semibold tracking-[-0.045em]">
          {t('layout.addPane')}
        </h2>
        <label className="mx-2 mt-3.5 flex h-10 shrink-0 items-center gap-2.5 rounded-chip bg-well px-3 text-muted-foreground focus-within:text-foreground">
          <Search className="size-4 shrink-0" />
          <input
            type="text"
            role="combobox"
            aria-expanded
            aria-controls="add-panel-list"
            aria-activedescendant={
              current ? `add-panel-${keyOf(current)}` : undefined
            }
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t(
              websites
                ? 'addPaneDialog.searchWithWebsites'
                : 'layout.searchPanes',
            )}
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>

        <div
          ref={list}
          id="add-panel-list"
          role="listbox"
          aria-label={t('layout.addPane')}
          // Room for the scrollbar from the first frame. Safari's engine lays the
          // list out without one, adds it, and leaves the rows as wide as they
          // were, cut off at the right until something else moves.
          className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-1 [scrollbar-gutter:stable] not-supports-[scrollbar-gutter:stable]:overflow-y-scroll"
        >
          {found.length === 0 && (
            <div className="px-2.5 py-6">
              <p className="text-[13.5px] font-medium">
                {t('common.noResults')}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {t('addPaneDialog.noMatchHint')}
              </p>
            </div>
          )}
          {websites && web && !searching && (
            <div role="group" aria-label={websitesTitle}>
              <p className="sticky top-0 z-1 bg-popover px-2.5 pt-3 pb-1.5 text-xs text-muted-foreground">
                {websitesTitle}
              </p>
              <div className="grid grid-cols-3 gap-1">
                {websites.sites.map((entry) => {
                  const { key, ...props } = option(entry)
                  return (
                    <button
                      key={key}
                      {...props}
                      className={cn(
                        'group/panel flex h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-chip px-1',
                        props['aria-selected'] ? 'bg-raised' : 'bg-well',
                        onDrag ? 'cursor-grab touch-none' : 'cursor-pointer',
                      )}
                    >
                      <SiteLogo
                        site={entry.site}
                        className="size-7 transition-transform duration-300 ease-drop group-hover/panel:scale-108 group-hover/panel:-rotate-7 motion-reduce:transition-none"
                      />
                      <span className="max-w-full truncate text-[12.5px] leading-none font-medium">
                        {entry.label}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="mt-1">
                {row({
                  ...web,
                  label: t('addPaneDialog.anyAddress'),
                })}
              </div>
            </div>
          )}
          {groups.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-label={group.label ?? undefined}
            >
              {group.label && (
                <p className="sticky top-0 z-1 bg-popover px-2.5 pt-3 pb-1.5 text-xs text-muted-foreground">
                  {group.label}
                </p>
              )}
              {group.entries.map(row)}
            </div>
          ))}
        </div>
        {children}
      </div>
    </div>
  )
}

const REQUIREMENT_ICON: Record<PaneRequirement['kind'], typeof Wallet> = {
  pair: Link2,
  wallet: Wallet,
  desktop: Monitor,
  singleton: CircleDot,
  access: Crown,
  capability: Puzzle,
}

/** What the panel you are pointing at looks like, and what it needs. */
function PanelCard({
  entry,
  blocked,
}: {
  entry: PanePickerEntry
  blocked: Blocked
}) {
  const { t } = useTranslation()
  const workspace = useWorkspace()
  const needs = useMemo(
    () => paneRequirements(entry.def, isOnePerBoard(entry.def, workspace)),
    [entry.def, workspace],
  )
  return (
    <div className="w-[300px] rounded-2xl bg-popover p-3 shadow-xl max-[860px]:hidden">
      <PanePreview
        archetype={resolvePreviewArchetype(entry.def)}
        title={entry.label}
        className="h-[210px]"
      />
      <p className="mt-2 px-1 text-[11px] text-muted-foreground">
        {t('addPaneDialog.sampleData')}
      </p>
      <div className="px-1 pb-1">
        <h3 className="mt-3 font-display text-[19px] leading-tight font-semibold tracking-[-0.035em]">
          {entry.label}
        </h3>
        {entry.description && (
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            {entry.description}
          </p>
        )}
        {needs.length > 0 && (
          <ul
            aria-label={t('addPaneDialog.needs.title')}
            className="mt-3 space-y-1.5"
          >
            {needs.map((need) => {
              const Icon = REQUIREMENT_ICON[need.kind]
              return (
                <li
                  key={
                    need.kind + ('capability' in need ? need.capability : '')
                  }
                  className="flex items-start gap-2 text-[12.5px] leading-snug text-muted-foreground"
                >
                  <Icon className="mt-px size-3.5 shrink-0" />
                  <span>
                    {t(requirementKey(need), {
                      level: need.kind === 'access' ? need.level : undefined,
                      capability:
                        need.kind === 'capability'
                          ? need.capability
                          : undefined,
                    })}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {blocked === 'desktop' && <GetDesktopButton entry={entry} />}
        {entry.sourceLabel && (
          <p className="mt-3 text-[11px] text-muted-foreground">
            {t('addPaneDialog.source', { plugin: entry.sourceLabel })}
          </p>
        )}
      </div>
    </div>
  )
}

/** The way in, right where somebody finds out that they need it. */
function GetDesktopButton({ entry }: { entry: PanePickerEntry }) {
  const { t } = useTranslation()
  const getDesktop = useDesktopCtaStore((s) => s.open)
  const os = detectOs()
  const OsIcon = os ? OS_ICON[os] : MonitorDown
  return (
    <button
      type="button"
      onClick={() => getDesktop(sceneOf(entry))}
      className="mt-3 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-chip bg-solid px-4 text-[14px] font-semibold text-solid-foreground transition-transform duration-100 outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5"
    >
      <OsIcon className="size-[18px] shrink-0" />
      <span className="truncate">{t('nav.getDesktopApp')}</span>
    </button>
  )
}
