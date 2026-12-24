// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'
import {
  Bot,
  Download,
  FilePlus2,
  History,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  SquareFunction,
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Input } from '@pairlens/ui/components/ui/input'

import type { ReactNode } from 'react'
import type {
  IndicatorModule,
  IndicatorScript,
} from '@/stores/indicator-scripts-store'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { HEADER_ICON } from '@/components/chrome/header-chrome'
import { PAGE_COLUMN_FLUSH } from '@/components/chrome/page-chrome'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { formatRelativeTime } from '@/lib/format-time'
import { resolveSeriesColor } from '@/lib/indicators/custom-indicator-presenter'
import { ABOUT, toast } from '@/lib/messages'
import { BLANK_SCRIPT, EXAMPLE_SCRIPTS } from '@/lib/python/examples'
import { askAssistant } from '@/stores/assistant-store'
import { botsUsingScript } from '@/lib/bots/bot-script-link'
import { useBotRunsStore } from '@/stores/bot-runs-store'
import { useBotsStore } from '@/stores/bots-store'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'

type ScriptListProps = {
  selectedId: string | null
  onSelect: (id: string) => void
  onExport: (script: IndicatorScript) => void
  /** Open the version log for one script. */
  onShowHistory: (script: IndicatorScript) => void
  /** Open the import/fork dialog. */
  onImport: () => void
}

/** Pick a name that doesn't collide with existing scripts ("RSI 2", ...). */
function uniqueName(base: string, scripts: Array<IndicatorScript>): string {
  const names = new Set(scripts.map((s) => s.name))
  if (!names.has(base)) return base
  let n = 2
  while (names.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}

export function ScriptList({
  selectedId,
  onSelect,
  onExport,
  onShowHistory,
  onImport,
}: ScriptListProps) {
  const { t } = useTranslation()
  const scripts = useIndicatorScriptsStore((s) => s.scripts)
  const createScript = useIndicatorScriptsStore((s) => s.createScript)
  const updateScript = useIndicatorScriptsStore((s) => s.updateScript)
  const deleteScript = useIndicatorScriptsStore((s) => s.deleteScript)
  // Deleting a script is not a private act: bots are deployments OF a script,
  // and one that outlives its strategy can neither run nor be restarted.
  const bots = useBotsStore((s) => s.bots)
  const loadBots = useBotsStore((s) => s.load)
  const deleteBot = useBotsStore((s) => s.deleteBot)
  const resetRun = useBotRunsStore((s) => s.resetRun)

  const [query, setQuery] = useState('')
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameName, setRenameName] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)

  // The bots store is loaded by whichever window runs the runtime; this page
  // may be another one, and an unloaded store would report no bots at all.
  useEffect(() => {
    loadBots()
  }, [loadBots])

  useEffect(() => {
    if (renameId) {
      setRenameName(scripts.find((s) => s.id === renameId)?.name ?? '')
    }
  }, [renameId, scripts])

  const handleCreate = (
    templateName: string,
    source: string,
    modules?: Array<IndicatorModule>,
  ) => {
    const id = createScript(uniqueName(templateName, scripts), source, modules)
    onSelect(id)
  }

  const handleRename = () => {
    if (!renameId || !renameName.trim()) return
    updateScript(renameId, { name: renameName.trim() })
    setRenameId(null)
  }

  const wanted = query.trim().toLowerCase()
  const shown = scripts.filter((script) =>
    script.name.toLowerCase().includes(wanted),
  )
  const deleteTarget = scripts.find((s) => s.id === deleteId)
  const deleteBots = deleteId ? botsUsingScript(bots, deleteId) : []

  /**
   * Deleting a script takes its bots with it, always — the alternative is a
   * deployment pointing at nothing, which keeps running until its next bar
   * close and can never be started again.
   *
   * Bots go first: the runtime reconciles off that store, so removing them is
   * what actually stops them, and doing it in this order means there is never
   * an instant where a live bot's strategy has already gone.
   */
  const handleDelete = () => {
    if (!deleteId) return
    for (const bot of deleteBots) {
      deleteBot(bot.id)
      resetRun(bot.id)
    }
    deleteScript(deleteId)
    setDeleteId(null)
    // The bots live on another page: without this, the consequence of the
    // confirmation happens entirely off screen.
    if (deleteBots.length > 0) {
      toast.success(
        t('indicatorsPage.deleteBotsDone', { count: deleteBots.length }),
        ABOUT.indicators,
      )
    }
  }

  return (
    <div
      className={cn(
        PAGE_COLUMN_FLUSH,
        'flex w-[208px] shrink-0 flex-col px-2.5 pt-3 pb-2.5',
      )}
    >
      <div className="flex h-8 shrink-0 items-center gap-1.5 pl-1.5">
        <h2 className="mr-auto truncate text-sm font-semibold">
          {t('indicatorsPage.scripts')}
        </h2>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className={cn(
                  HEADER_ICON,
                  'hover:bg-raised data-popup-open:bg-raised',
                )}
                aria-label={t('indicatorsPage.newIndicator')}
                title={t('indicatorsPage.newIndicator')}
              />
            }
          >
            <Plus className="size-[18px]" strokeWidth={2.25} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {/* First in the create menu because "describe it" is the fastest
                of the three ways to a script, and a menu that only offered
                blank files and templates hid that. */}
            <DropdownMenuItem
              onClick={() =>
                askAssistant(t('assistantDock.suggest.indicators'))
              }
            >
              <AssistantMark className="size-4 text-field-iris" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{t('assistant.buildWithAi')}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {t('assistant.buildWithAiHint')}
                </span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() =>
                handleCreate(t('indicatorsPage.blankName'), BLANK_SCRIPT)
              }
            >
              <FilePlus2 className="size-3.5" />
              {t('indicatorsPage.startFromScratch')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onImport}>
              <Download className="size-3.5" />
              {t('indicatorsPage.importTitle')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {/* Grouped by kind: a flat list left users unable to tell which
                templates could actually be deployed as a bot. */}
            {(['indicator', 'strategy'] as const).map((kind) => (
              <DropdownMenuGroup key={kind}>
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  {kind === 'strategy'
                    ? t('indicatorsPage.templatesStrategies')
                    : t('indicatorsPage.templatesIndicators')}
                </DropdownMenuLabel>
                {EXAMPLE_SCRIPTS.filter((e) => e.kind === kind).map(
                  (example) => (
                    <DropdownMenuItem
                      key={example.name}
                      onClick={() =>
                        handleCreate(
                          example.name,
                          example.source,
                          example.modules,
                        )
                      }
                    >
                      {kind === 'strategy' ? (
                        <Bot className="size-3.5" />
                      ) : (
                        <SquareFunction className="size-3.5" />
                      )}
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{example.name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {example.hint}
                        </span>
                      </span>
                    </DropdownMenuItem>
                  ),
                )}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <label className="mt-0.5 mb-2 flex h-9 shrink-0 items-center gap-2 rounded-chip bg-raised px-[11px] text-muted-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring">
        <Search aria-hidden className="size-4 shrink-0" strokeWidth={2.25} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
          placeholder={t('search.short')}
          aria-label={t('indicatorsPage.searchScripts')}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] font-medium text-foreground outline-hidden placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
      </label>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-[3px] overflow-y-auto [scrollbar-width:none]">
        {scripts.length === 0 || shown.length === 0 ? (
          <p className="px-[11px] py-2 text-[13px] text-pretty text-muted-foreground">
            {scripts.length === 0
              ? t('indicatorsPage.sidebarEmpty')
              : t('indicatorsPage.noScriptFound')}
          </p>
        ) : null}
        {shown.map((script) => (
          <ScriptRow
            key={script.id}
            script={script}
            selected={script.id === selectedId}
            onSelect={() => onSelect(script.id)}
          >
            <DropdownMenuItem onClick={() => setRenameId(script.id)}>
              <Pencil className="size-3.5" />
              {t('indicatorsPage.rename')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onShowHistory(script)}>
              <History className="size-3.5" />
              {t('indicatorsPage.versionHistory')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!script.meta}
              onClick={() => onExport(script)}
            >
              <Package className="size-3.5" />
              {t('indicatorsPage.export')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setDeleteId(script.id)}
            >
              <Trash2 className="size-3.5" />
              {t('indicatorsPage.delete')}
            </DropdownMenuItem>
          </ScriptRow>
        ))}
      </div>

      {/* Rename dialog */}
      <Dialog
        open={!!renameId}
        onOpenChange={(open) => !open && setRenameId(null)}
      >
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>{t('indicatorsPage.renameTitle')}</DialogTitle>
          </DialogHeader>
          <Input
            placeholder={t('indicatorsPage.namePlaceholder')}
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRename()}
            autoFocus
          />
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => setRenameId(null)}>
              {t('indicatorsPage.cancel')}
            </Button>
            <Button
              size="sm"
              onClick={handleRename}
              disabled={!renameName.trim()}
            >
              {t('indicatorsPage.rename')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteBots.length > 0
                ? t('indicatorsPage.deleteBotsTitle')
                : t('indicatorsPage.deleteTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteBots.length > 0
                ? t('indicatorsPage.deleteBotsDescription', {
                    name: deleteTarget?.name ?? '',
                    count: deleteBots.length,
                  })
                : t('indicatorsPage.deleteDescription', {
                    name: deleteTarget?.name ?? '',
                  })}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {/* Named, not counted: "2 bots" is not enough to decide with when one
              of them might be the live one. Outside the description because a
              list cannot live inside a paragraph. */}
          {deleteBots.length > 0 && (
            <ul className="grid gap-1.5 rounded-xl bg-down-wash p-3 text-[13px]">
              {deleteBots.map((bot) => (
                <li key={bot.id} className="flex items-center gap-2">
                  <Bot className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{bot.name}</span>
                  <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                    {bot.pair} {bot.timeframe}
                  </span>
                  {bot.mode === 'live' && (
                    <span className="shrink-0 text-xs font-semibold text-down-text">
                      {t('botsPage.modeLive')}
                    </span>
                  )}
                  {bot.enabled && (
                    <span className="shrink-0 text-xs font-semibold text-caution">
                      {t('botsPage.statusRunning')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>{t('indicatorsPage.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant={deleteBots.length > 0 ? 'destructive' : undefined}
              onClick={handleDelete}
            >
              {deleteBots.length > 0
                ? t('indicatorsPage.deleteBotsAction', {
                    count: deleteBots.length,
                  })
                : t('indicatorsPage.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** The colours a script draws in, once each. */
export function scriptColors(
  script: IndicatorScript,
  theme: Parameters<typeof resolveSeriesColor>[2],
): Array<string> {
  const colors = (script.meta?.series ?? [])
    .filter((series) => series.style !== 'background')
    .map((series, at) => resolveSeriesColor(series.color, at, theme))
  return [...new Set(colors)].slice(0, 4)
}

/**
 * One script. Under its name, what it is: only a strategy can be tested and
 * run as a bot, so that is the one thing worth reading in every row. What went
 * wrong follows it, and the colours are the ones it draws in.
 */
function ScriptRow({
  script,
  selected,
  onSelect,
  children,
}: {
  script: IndicatorScript
  selected: boolean
  onSelect: () => void
  /** The items of its menu. */
  children: ReactNode
}) {
  const { t } = useTranslation()
  const theme = usePairlensChartTheme('card')
  const failed = script.metaError !== null
  const kind =
    !script.meta || failed
      ? null
      : script.meta.strategy
        ? t('indicatorsPage.kindStrategy')
        : t('indicatorsPage.kindIndicator')
  const state = failed
    ? t('indicatorsPage.statusError')
    : script.meta
      ? null
      : t('indicatorsPage.neverRun')
  return (
    <div
      className={cn(
        'group/script relative rounded-[11px] transition-colors',
        selected
          ? 'bg-(--section-indicators) text-ink'
          : 'hover:bg-well has-data-popup-open:bg-well',
      )}
    >
      <button
        type="button"
        aria-current={selected || undefined}
        onClick={onSelect}
        className="block w-full cursor-pointer rounded-[11px] px-[11px] pt-[9px] pb-2.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <b className="block truncate pr-5 font-display text-[15px] leading-[1.2] font-semibold tracking-[-0.03em]">
          {script.name}
        </b>
        <span className="mt-0.5 flex items-center gap-2 text-[12.3px] leading-[1.3]">
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              selected ? 'opacity-75' : 'text-muted-foreground',
            )}
          >
            {kind}
            {kind && state ? ', ' : null}
            {state ? (
              <span className={cn(failed && !selected && 'text-down-text')}>
                {state}
              </span>
            ) : null}
          </span>
          <span aria-hidden className="flex shrink-0 gap-[3px]">
            {scriptColors(script, theme).map((color) => (
              <i
                key={color}
                className="size-[9px] rounded-[3px]"
                style={{ backgroundColor: selected ? 'var(--ink)' : color }}
              />
            ))}
          </span>
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={t('indicatorsPage.scriptActions')}
              className="absolute top-1.5 right-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-md opacity-0 outline-hidden transition-opacity group-hover/script:opacity-100 hover:bg-current/15 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current data-popup-open:opacity-100"
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              {t('indicatorsPage.updated', {
                time: formatRelativeTime(script.updatedAt),
              })}
            </DropdownMenuLabel>
            {children}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
