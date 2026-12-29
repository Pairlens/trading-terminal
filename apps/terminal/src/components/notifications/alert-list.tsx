// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything that watches the market for you, and what it told you.
 *
 * An alert says what it waits for and how far the price still is from it. A
 * flow only says its name: what is in it is on the canvas.
 */
import { readSimpleAlert } from '@pairlens/notification-engine/simple-alerts'
import {
  BellPlus,
  Copy,
  FilePlus2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Workflow,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Switch } from '@pairlens/ui/components/ui/switch'

import { NotificationActivityList } from './notification-activity'
import {
  NOTIFICATION_TEMPLATES,
  applyNotificationTemplate,
} from './notification-templates'

import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'
import type { ReactNode } from 'react'
import type { AlertWords } from '@/lib/notifications/say-alert'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { NameDialog, RemoveDialog } from '@/components/builders/item-dialogs'
import { HEADER_ICON } from '@/components/chrome/header-chrome'
import { PAGE_COLUMN_FLUSH, PAGE_RULE } from '@/components/chrome/page-chrome'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useLivePairPrice } from '@/hooks/use-live-pair-price'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { alertWords, ruleTitle } from '@/lib/notifications/say-alert'
import { awayFrom } from '@/lib/notifications/alert-draft'
import { percentText } from '@/lib/workflows/step-text'
import { askAssistant } from '@/stores/assistant-store'
import {
  selectUnreadCount,
  useNotificationLogStore,
} from '@/stores/notification-log-store'
import { useNotificationStore } from '@/stores/notification-store'

export type AlertTab = 'armed' | 'activity'

type Asking =
  { what: 'name' } | { what: 'rename' | 'delete'; id: string; name: string }

export function AlertList({
  selectedId,
  tab,
  onTab,
  onSelect,
  onNew,
  leave,
  children,
  className,
}: {
  selectedId: string | null
  tab: AlertTab
  /** Without it, what rang before is all there is to see. */
  onTab?: (tab: AlertTab) => void
  onSelect: (id: string) => void
  onNew: () => void
  /** Runs what it is given, once nothing unsaved is in the way. */
  leave: (then: () => void) => void
  /** Under the list: what belongs to the one that is open. */
  children?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const rules = useNotificationStore((s) => s.rules)
  const createRule = useNotificationStore((s) => s.createRule)
  const deleteRule = useNotificationStore((s) => s.deleteRule)
  const renameRule = useNotificationStore((s) => s.renameRule)
  const startEditing = useNotificationStore((s) => s.startEditing)
  const unread = useNotificationLogStore(selectUnreadCount)
  const [asking, setAsking] = useState<Asking | null>(null)
  const duplicateRule = useNotificationStore((s) => s.duplicateRule)

  const said = rules.map((rule) => ({ rule, words: alertWords(t, rule) }))
  const alerts = said.flatMap(({ rule, words }) =>
    words ? [{ rule, words }] : [],
  )
  const flows = said.filter(({ words }) => !words)
  const rowOf = (rule: NotificationRuleDSL) => ({
    rule,
    selected: rule.id === selectedId,
    onSelect: () => onSelect(rule.id),
    onRename: () => setAsking({ what: 'rename', id: rule.id, name: rule.name }),
    onDelete: () => {
      const { bindings } = useNotificationStore.getState()
      const pairs = bindings
        .filter((binding) => binding.ruleId === rule.id)
        .map((binding) => binding.pair)
      const { pair, text } = ruleTitle(t, rule, pairs)
      const name = pair ? `${pair}: ${text}` : text
      setAsking({ what: 'delete', id: rule.id, name })
    },
    // A copy is made to be changed.
    onCopy: () => {
      const id = duplicateRule(rule.id)
      if (id) onSelect(id)
    },
  })

  return (
    <aside className={cn(PAGE_COLUMN_FLUSH, 'gap-1.5 p-2.5', className)}>
      <div className="flex h-[34px] shrink-0 items-center gap-[3px]">
        <div role="tablist" className="flex min-w-0 flex-1 gap-[3px]">
          {(['armed', 'activity'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              disabled={id === 'armed' && !onTab}
              onClick={() => onTab?.(id)}
              className={cn(PICK, 'min-w-0 px-[11px]', tab === id && PICK_ON)}
            >
              <span className="truncate">
                {id === 'armed'
                  ? t('notifications.bell.tabArmed')
                  : t('notifications.bell.tabActivity')}
              </span>
              {id === 'activity' && unread > 0 && tab !== 'activity' ? (
                <span
                  className="ml-1.5 rounded-md bg-(--section) px-1.5 text-xs font-semibold text-ink tabular-nums"
                  aria-label={t('notifications.bell.unread', { count: unread })}
                >
                  {unread}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <AddMenu
          onNew={onNew}
          onBlank={() => setAsking({ what: 'name' })}
          leave={leave}
        />
      </div>

      {tab === 'activity' ? (
        <Activity />
      ) : (
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 [scrollbar-width:none]">
          {rules.length === 0 ? (
            <p className="px-3 py-2 text-[13px] text-pretty text-muted-foreground">
              {t('notifications.list.nothing')}
            </p>
          ) : null}
          {alerts.map(({ rule, words }) => (
            <AlertRow key={rule.id} words={words} {...rowOf(rule)} />
          ))}
          {alerts.length > 0 && flows.length > 0 ? (
            <hr className={cn(PAGE_RULE, 'mx-3 my-1.5')} />
          ) : null}
          {flows.map(({ rule }) => (
            <Row
              key={rule.id}
              {...rowOf(rule)}
              icon={<Workflow className="size-4 text-(--mark)" />}
              name={rule.name}
            />
          ))}
        </div>
      )}
      {children}
      {/* The other kind than the one on screen. */}
      <Button
        variant="secondary"
        size="lg"
        className="shrink-0"
        onClick={selectedId ? onNew : () => setAsking({ what: 'name' })}
      >
        <Plus />
        {selectedId
          ? t('notifications.simple.newTitle')
          : t('notifications.simple.newFlow')}
      </Button>

      {asking?.what === 'name' ? (
        <NameDialog
          title={t('notifications.newFlow')}
          placeholder={t('notifications.builder.sidebar.rulePlaceholder')}
          action={t('common.create')}
          onName={(name) => leave(() => startEditing(createRule(name)))}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking?.what === 'rename' ? (
        <NameDialog
          title={t('notifications.builder.sidebar.renameRuleTitle')}
          placeholder={t('notifications.builder.sidebar.rulePlaceholder')}
          action={t('notifications.builder.sidebar.rename')}
          initial={asking.name}
          onName={(name) => renameRule(asking.id, name)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking?.what === 'delete' ? (
        <RemoveDialog
          title={t('notifications.list.deleteTitle', { name: asking.name })}
          description={t('notifications.list.deleteBody')}
          onRemove={() => deleteRule(asking.id)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </aside>
  )
}

function AddMenu({
  onNew,
  onBlank,
  leave,
}: {
  onNew: () => void
  onBlank: () => void
  leave: (then: () => void) => void
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn(
              HEADER_ICON,
              'hover:bg-raised data-popup-open:bg-raised',
            )}
            aria-label={t('terminal.createAlert')}
            title={t('terminal.createAlert')}
          />
        }
      >
        <Plus className="size-[18px]" strokeWidth={2.25} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem
          onClick={() => askAssistant(t('assistantDock.suggest.notifications'))}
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
        <DropdownMenuItem onClick={onNew}>
          <BellPlus className="size-3.5" />
          {t('notifications.simple.newTitle')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onBlank}>
          <FilePlus2 className="size-3.5" />
          {t('notifications.newFlow')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            {t('notifications.list.flowsToStart')}
          </DropdownMenuLabel>
          {NOTIFICATION_TEMPLATES.map((template) => (
            <DropdownMenuItem
              key={template.id}
              onClick={() => leave(() => applyNotificationTemplate(template))}
            >
              {t(`notifications.templates.${template.id}.title`, {
                defaultValue: template.title,
              })}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type RowProps = {
  rule: NotificationRuleDSL
  selected: boolean
  onSelect: () => void
  onRename: () => void
  onCopy: () => void
  onDelete: () => void
}

function AlertRow({ words, ...row }: RowProps & { words: AlertWords }) {
  const { rule } = row
  const { t } = useTranslation()
  const on = useNotificationStore((s) =>
    s.bindings.find((binding) => binding.ruleId === rule.id),
  )
  const pair = on?.pair ?? ''
  const { name, symbol } = useInstrumentName(pair, on?.market ?? '')
  const own = !words.isGenerated(rule.name, pair)
  const waits = words.text
  const spec = readSimpleAlert(rule)
  const armed = rule.enabled !== false && on !== undefined
  return (
    <Row
      {...row}
      icon={
        symbol || pair ? (
          <PairAvatar
            base={pair.split('-')[0]}
            market={on?.market}
            size="sm"
            className="size-[26px]"
          />
        ) : null
      }
      name={own ? rule.name : name || rule.name}
    >
      {armed && spec?.kind === 'price-level' ? (
        <Away
          spec={spec}
          pair={pair}
          market={on.market}
          says={own ? `${name}: ${waits}` : waits}
        />
      ) : (
        <Says>
          {on
            ? own
              ? `${name}: ${waits}`
              : waits
            : t('notifications.builder.sidebar.noBindings')}
        </Says>
      )}
    </Row>
  )
}

const Says = ({ children }: { children: ReactNode }) => (
  <span className="block text-[12.5px] leading-[1.35] text-pretty text-(--says)">
    {children}
  </span>
)

/** The one part of the list that follows the price. */
function Away({
  spec,
  pair,
  market,
  says,
}: {
  spec: SimpleAlertSpec & { kind: 'price-level' }
  pair: string
  market: string
  says: string
}) {
  const { t } = useTranslation()
  const { price } = useLivePairPrice(pair, market)
  const away = price ? awayFrom(spec.price, price, spec.direction) : null
  return (
    <>
      <Says>
        {says}
        {away === null
          ? null
          : `, ${
              away < 0
                ? t('notifications.list.past')
                : t('notifications.list.away', {
                    percent: percentText(Math.round(away * 10) / 10, false),
                  })
            }`}
      </Says>
      <span className="mt-1.5 block h-2 rounded-[3px] bg-(--track)">
        <i
          className="block h-full rounded-[3px] bg-(--mark) transition-[width] duration-500 ease-settle"
          style={{
            width: `${away === null ? 0 : away < 0 ? 100 : Math.max(4, 100 - away * 6)}%`,
          }}
        />
      </span>
    </>
  )
}

function Row({
  rule,
  selected,
  icon,
  name,
  onSelect,
  onRename,
  onCopy,
  onDelete,
  children,
}: RowProps & { icon: ReactNode; name: string; children?: ReactNode }) {
  const { t } = useTranslation()
  const toggleRule = useNotificationStore((s) => s.toggleRule)
  const on = rule.enabled !== false
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <div
      ref={row}
      className={cn(
        'group/alert relative shrink-0 rounded-xl transition-colors',
        selected
          ? 'bg-(--section) text-ink [--mark:var(--ink)] [--says:color-mix(in_oklab,var(--ink)_78%,transparent)] [--track:color-mix(in_oklab,var(--ink)_20%,transparent)]'
          : 'hover:bg-well has-data-popup-open:bg-well [--mark:var(--section)] [--says:var(--quiet)] [--track:var(--raised)]',
      )}
    >
      <button
        type="button"
        aria-current={selected || undefined}
        onClick={onSelect}
        className="block w-full cursor-pointer rounded-xl px-3 py-2.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            'flex min-h-[26px] items-center gap-[9px] pr-[50px]',
            children ? 'mb-1' : null,
            !on && 'opacity-55',
          )}
        >
          <span className="grid shrink-0 place-items-center">{icon}</span>
          <span className="min-w-0 flex-1 font-display text-[15.5px] leading-[1.15] font-semibold tracking-[-0.03em] wrap-anywhere">
            {name}
          </span>
        </span>
        <span className={cn('block', !on && 'opacity-55')}>{children}</span>
      </button>
      <span className="absolute top-2.5 right-3 flex h-[26px] items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={t('flow.actionsFor', { name })}
                className={cn(
                  'inline-flex size-6 cursor-pointer items-center justify-center rounded-md opacity-0 outline-hidden transition-opacity group-hover/alert:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current data-popup-open:opacity-100',
                  selected
                    ? 'bg-(--section) hover:bg-ink/15'
                    : 'bg-well hover:bg-raised',
                )}
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={onRename}>
              <Pencil className="size-3.5" />
              {t('notifications.builder.sidebar.rename')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onCopy}>
              <Copy className="size-3.5" />
              {t('botsPage.duplicate')}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 className="size-3.5" />
              {t('common.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Switch
          checked={on}
          aria-label={t('notifications.list.onOff', { name })}
          onCheckedChange={() => toggleRule(rule.id)}
          className={
            selected
              ? 'data-checked:bg-ink data-unchecked:bg-ink/25 [&>[data-slot=switch-thumb]]:data-checked:bg-(--section) [&>[data-slot=switch-thumb]]:data-unchecked:bg-ink/60'
              : 'data-checked:bg-(--section)'
          }
        />
      </span>
    </div>
  )
}

// ── Activity ─────────────────────────────────────────────────────────

function Activity() {
  const { t } = useTranslation()
  const entries = useNotificationLogStore((s) => s.entries)
  const clear = useNotificationLogStore((s) => s.clear)
  const markSeen = useNotificationLogStore((s) => s.markSeen)
  const [since] = useState(() => useNotificationLogStore.getState().seenAt)
  // Looking at them is having seen them, also the one that rings meanwhile.
  useEffect(() => {
    markSeen()
  }, [entries, markSeen])
  return (
    <>
      <NotificationActivityList
        entries={entries}
        unreadSince={since}
        emptyLabel={t('notifications.bell.noActivityYet')}
        className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]"
      />
      {entries.length > 0 ? (
        <Button variant="ghost" size="sm" className="shrink-0" onClick={clear}>
          {t('notifications.builder.sidebar.clearActivity')}
        </Button>
      ) : null}
    </>
  )
}
