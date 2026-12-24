// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bot picker: every deployment in one column, each with what it has made
 * and the switch that arms it. Deciding which ones should be on is a comparison
 * between them, so the switches sit here and nowhere else.
 */
import { useEffect, useState } from 'react'
import { Copy, MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react'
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
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Input } from '@pairlens/ui/components/ui/input'
import { Switch } from '@pairlens/ui/components/ui/switch'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import { KeepAwakeToggle } from './keep-awake-toggle'
import {
  TONE_TEXT,
  pnlClass,
  requestBotToggle,
  rowStateKey,
  rowTone,
} from './bot-display'
import { ModeTag } from './mode-tag'

import type { BotDefinition } from '@pairlens/bot-engine/types'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { HEADER_CHIP, HEADER_ICON } from '@/components/chrome/header-chrome'
import { PAGE_COLUMN_FLUSH } from '@/components/chrome/page-chrome'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { quoteMoney, quoteOf } from '@/lib/bots/quote-money'
import { ABOUT, toast } from '@/lib/messages'
import { askAssistant } from '@/stores/assistant-store'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { isScriptMissing } from '@/lib/bots/bot-script-link'
import { useBotRunsStore } from '@/stores/bot-runs-store'
import { useBotsStore } from '@/stores/bots-store'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'

type BotListProps = {
  selectedId: string | null
  /** Just armed: its tag still says Paper until the words land on it. */
  landingId: string | null
  onSelect: (id: string) => void
  /** Opens the create flow — the list owns the button, the page owns the dialog. */
  onCreate: () => void
  /** Arming a live bot is the page's dialog, not something a row decides. */
  onRequestArm: (bot: BotDefinition) => void
}

/** Pick a name that doesn't collide with an existing bot ("EMA cross 2", ...). */
function uniqueName(base: string, bots: Array<BotDefinition>): string {
  const names = new Set(bots.map((bot) => bot.name))
  if (!names.has(base)) return base
  let n = 2
  while (names.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}

export function BotList({
  selectedId,
  landingId,
  onSelect,
  onCreate,
  onRequestArm,
}: BotListProps) {
  const { t } = useTranslation()
  const bots = useBotsStore((s) => s.bots)
  const updateBot = useBotsStore((s) => s.updateBot)
  const deleteBot = useBotsStore((s) => s.deleteBot)
  const duplicateBot = useBotsStore((s) => s.duplicateBot)
  const stopAll = useBotsStore((s) => s.stopAll)
  const setEnabled = useBotsStore((s) => s.setEnabled)
  const resetRun = useBotRunsStore((s) => s.resetRun)
  const { markets } = useAvailableMarkets()

  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameName, setRenameName] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)

  useEffect(() => {
    if (renameId) {
      setRenameName(bots.find((bot) => bot.id === renameId)?.name ?? '')
    }
  }, [renameId, bots])

  const runningCount = bots.filter((bot) => bot.enabled).length
  const deleteTarget = bots.find((bot) => bot.id === deleteId)

  const handleRename = () => {
    if (!renameId || !renameName.trim()) return
    updateBot(renameId, { name: renameName.trim() })
    setRenameId(null)
  }

  const handleDuplicate = (bot: BotDefinition) => {
    const id = duplicateBot(bot.id, uniqueName(bot.name, bots))
    if (id) onSelect(id)
  }

  return (
    <div
      className={cn(
        PAGE_COLUMN_FLUSH,
        'flex w-[280px] shrink-0 flex-col p-2.5',
      )}
    >
      <div className="flex h-[34px] shrink-0 items-center gap-1.5 pr-1.5 pl-2">
        <h2 className="mr-auto text-sm font-semibold">
          {t('botsPage.sidebarTitle')}
        </h2>
        {/* Deploying a bot from nothing is a conversation (which strategy,
            which market, how big), so the assistant sits beside the button
            with the request already written. */}
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className={HEADER_ICON}
                onClick={() => askAssistant(t('assistantDock.suggest.bots'))}
                aria-label={t('assistant.title')}
              />
            }
          >
            <AssistantMark className="size-[18px] text-field-iris" />
          </TooltipTrigger>
          <TooltipContent>{t('assistant.title')}</TooltipContent>
        </Tooltip>
        <button
          type="button"
          onClick={onCreate}
          className={cn(HEADER_CHIP, 'bg-raised hover:bg-key')}
        >
          <Plus className="size-4" strokeWidth={2.25} />
          {t('botsPage.newBot')}
        </button>
      </div>

      <div className="mt-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-0.5 overflow-y-auto [scrollbar-width:none]">
        {bots.length === 0 && (
          <p className="px-2 py-3 text-[13px] text-pretty text-muted-foreground">
            {t('botsPage.sidebarEmpty')}
          </p>
        )}
        {bots.map((bot) => (
          <BotRow
            key={bot.id}
            bot={bot}
            selected={bot.id === selectedId}
            landing={bot.id === landingId}
            venueLabel={
              markets.find((m) => m.value === bot.market)?.label ??
              bot.market.toUpperCase()
            }
            onSelect={() => onSelect(bot.id)}
            onRename={() => setRenameId(bot.id)}
            onDuplicate={() => handleDuplicate(bot)}
            onDelete={() => setDeleteId(bot.id)}
            setEnabled={setEnabled}
            onRequestArm={() => onRequestArm(bot)}
          />
        ))}
      </div>

      <div className="grid shrink-0 gap-3 border-t border-(--pane-rule) pt-3">
        {/* The remedy sits with the constraint it answers: bots only run while
            this machine is awake, and this is the switch that keeps it so. */}
        <KeepAwakeToggle armed={runningCount > 0} />
        {/* Kill switch: always mounted, never behind a confirm. Turning bots
            off can only ever make the situation safer, and a confirm step is
            exactly what you don't want mid-panic. */}
        <Button
          variant="secondary"
          className="h-11 gap-2 rounded-xl text-[15px]"
          disabled={runningCount === 0}
          onClick={() => {
            stopAll()
            toast.success(t('botsPage.stopAllDone'), ABOUT.bots)
          }}
        >
          <Power className="size-[17px]" strokeWidth={2.25} />
          {t('botsPage.stopAll')}
          <span className="font-medium text-muted-foreground tabular-nums">
            {t('botsPage.countOn', { count: runningCount })}
          </span>
        </Button>
      </div>

      {/* Rename dialog */}
      <Dialog
        open={!!renameId}
        onOpenChange={(open) => !open && setRenameId(null)}
      >
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>{t('botsPage.renameTitle')}</DialogTitle>
          </DialogHeader>
          <Input
            placeholder={t('botsPage.namePlaceholder')}
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRename()}
            autoFocus
          />
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => setRenameId(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              onClick={handleRename}
              disabled={!renameName.trim()}
            >
              {t('botsPage.rename')}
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
            <AlertDialogTitle>{t('botsPage.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('botsPage.deleteDescription', {
                name: deleteTarget?.name ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              size="sm"
              onClick={() => {
                if (deleteId) {
                  // The run log is a record of THIS bot; nothing else can read
                  // it once the definition is gone, so it goes too.
                  deleteBot(deleteId)
                  resetRun(deleteId)
                }
                setDeleteId(null)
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

type BotRowProps = {
  bot: BotDefinition
  selected: boolean
  landing: boolean
  venueLabel: string
  onSelect: () => void
  onRename: () => void
  onDuplicate: () => void
  onDelete: () => void
  setEnabled: (id: string, enabled: boolean) => void
  onRequestArm: () => void
}

function BotRow({
  bot,
  selected,
  landing,
  venueLabel,
  onSelect,
  onRename,
  onDuplicate,
  onDelete,
  setEnabled,
  onRequestArm,
}: BotRowProps) {
  const { t } = useTranslation()
  // A primitive selector, not `getRun()`: the runtime replaces the whole runs
  // map on every bar, and reading a status string means only the rows whose
  // status actually moved re-render (and nothing allocates per snapshot).
  const status = useBotRunsStore((s) => s.runs[bot.id]?.status) ?? 'stopped'
  // A boolean, not the script record: this row only asks whether the strategy
  // still exists, and selecting the object would re-render every row whenever
  // anything about any script changed.
  const scriptMissing = useIndicatorScriptsStore((s) =>
    isScriptMissing(s, bot.scriptId),
  )
  const made = useBotRunsStore((s) =>
    (s.runs[bot.id]?.trades.length ?? 0) > 0
      ? (s.runs[bot.id]?.realizedPnl ?? null)
      : null,
  )
  const tone = rowTone(status, bot.needsRearm === true, scriptMissing)
  const word = rowStateKey(status, bot.needsRearm === true, scriptMissing)

  // Arming is refused rather than merely ignored: the switch says so before it
  // is touched, and `requestBotToggle` refuses again behind it.
  const toggle = (
    <Switch
      checked={bot.enabled}
      disabled={scriptMissing}
      onCheckedChange={(next) =>
        requestBotToggle({ ...bot, scriptMissing }, next === true, {
          setEnabled,
          requestArm: onRequestArm,
        })
      }
      aria-label={t('botsPage.toggleAria', { name: bot.name })}
      size="sm"
      className="shrink-0 data-checked:bg-(--section-bots)"
    />
  )

  return (
    <div
      className={cn(
        'group rounded-xl transition-colors hover:bg-well',
        selected && 'bg-raised hover:bg-raised',
      )}
    >
      {/* A real button, not a clickable div: this is the row's primary action
          and it has to be reachable by keyboard. The menu and the switch stay
          siblings, since a button cannot nest a button. */}
      <button
        type="button"
        className="grid w-full cursor-pointer grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-x-[11px] rounded-xl px-2.5 pt-2.5 pb-1.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
      >
        <PairAvatar base={bot.pair.split('-')[0]} className="size-[34px]" />
        <span className="min-w-0">
          <span className="block truncate font-display text-[16.5px] leading-[1.15] font-semibold tracking-[-0.03em]">
            {bot.name}
          </span>
          <span className="block truncate text-[12.5px] leading-[1.3] text-muted-foreground">
            {bot.pair}, {bot.timeframe}, {venueLabel}
          </span>
        </span>
        {made === null ? null : (
          <span
            className={cn(
              'self-start pt-px text-right font-display text-[15px] leading-[1.15] font-semibold tracking-[-0.02em] tabular-nums',
              pnlClass(made),
            )}
          >
            {quoteMoney(made, quoteOf(bot.pair), { signed: true, whole: true })}
          </span>
        )}
      </button>

      <div className="relative flex h-[34px] items-center gap-2 pr-2.5 pb-2 pl-[55px]">
        <ModeTag mode={landing ? 'paper' : bot.mode} botId={bot.id} />
        <span
          title={t(word)}
          className={cn(
            'min-w-0 flex-1 truncate text-[12.5px] font-medium tracking-[-0.01em]',
            TONE_TEXT[tone],
          )}
        >
          {t(word)}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                // Over the end of the word, never beside it: the word is what
                // the row is for, and it needs all the room there is.
                className="absolute top-px right-[46px] inline-flex size-6 cursor-pointer items-center justify-center rounded-pick bg-raised text-muted-foreground opacity-0 transition-opacity outline-hidden group-hover:opacity-100 hover:bg-key hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:opacity-100 pointer-coarse:opacity-100"
                aria-label={t('botsPage.botActions')}
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={onRename}>
              <Pencil />
              {t('botsPage.rename')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onDuplicate}>
              <Copy />
              {t('botsPage.duplicate')}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 />
              {t('common.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* A disabled switch swallows its own pointer events, so the reason it
            is dead has to be hung on a wrapper or it never appears. */}
        {scriptMissing ? (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex" />}>
              {toggle}
            </TooltipTrigger>
            <TooltipContent>{t('botsPage.scriptMissingTitle')}</TooltipContent>
          </Tooltip>
        ) : (
          toggle
        )}
      </div>
    </div>
  )
}
