// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Earlier conversations, in the assistant's own window.
 *
 * Not a rail beside the chat: a list you open when you want something from
 * before and that closes the moment you pick it, so the chat keeps the whole
 * window the rest of the time. Desktop and phone mount the same list; the
 * phone only gives it bigger rows.
 *
 * Three things a row says without being opened: what the conversation was
 * about (its tile), whether it is still answering or waits for you, and when.
 * The search goes over the names and over everything that was said.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  ArrowUpRight,
  Cloud,
  MessageSquare,
  Pencil,
  Trash2,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@pairlens/ui/components/ui/context-menu'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import { AssistantSyncBanner } from './assistant-sync-banner'
import { ConversationTile } from './conversation-tile'
import type { ConversationDigest } from '@/lib/assistant-core/conversation-digest'
import type { AssistantConversationMeta } from '@/stores/assistant-conversations-store'
import {
  MAX_TITLE_CHARS,
  useAssistantConversationsStore,
} from '@/stores/assistant-conversations-store'
import { excerptAround } from '@/lib/assistant-core/conversation-digest'
import {
  UNDO_MS,
  restoreConversation,
  trashConversation,
  useConversationTrash,
} from '@/lib/assistant-core/conversation-trash'
import { useConversationDigests } from '@/lib/assistant-core/use-conversation-digests'
import { track } from '@/lib/analytics-events'
import { useAssistantStore } from '@/stores/assistant-store'
import { useCloudSyncPreferences } from '@/hooks/use-cloud-sync'
import { syncDomainDefault } from '@/lib/sync/sync-domains'

/** Which mount the list is rendered from. Reported with every action. */
export type AssistantRailSurface = 'dock' | 'mobile'

/** Until a thread has been read there is nothing to say about it. */
const UNREAD: ConversationDigest = {
  topic: { kind: 'talk' },
  text: '',
  waiting: false,
}

/**
 * Day buckets, newest first. `maxAge` is calendar days back from today, so
 * a message sent twenty minutes ago at 00:10 is Yesterday, which is what
 * the person who wrote it at 23:50 would call it too. The labels are
 * catalog keys written out in full, not composed: the i18n audit reads
 * source statically.
 */
const GROUPS = [
  { id: 'today', labelKey: 'assistantDock.conversations.today', maxAge: 0 },
  {
    id: 'yesterday',
    labelKey: 'assistantDock.conversations.yesterday',
    maxAge: 1,
  },
  {
    id: 'week',
    labelKey: 'assistantDock.conversations.previous7Days',
    maxAge: 6,
  },
  { id: 'older', labelKey: 'assistantDock.conversations.older', maxAge: null },
] as const

/** Calendar days between a timestamp and today, in the viewer's own zone. */
function daysAgo(timestamp: number, now: Date): number {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const then = new Date(timestamp)
  then.setHours(0, 0, 0, 0)
  return Math.round((start.getTime() - then.getTime()) / 86_400_000)
}

type Group = {
  id: string
  labelKey: string
  items: Array<AssistantConversationMeta>
}

export function groupConversations(
  conversations: Array<AssistantConversationMeta>,
  now: Date = new Date(),
): Array<Group> {
  const groups: Array<Group> = GROUPS.map((group) => ({
    id: group.id,
    labelKey: group.labelKey,
    items: [],
  }))
  for (const conversation of conversations) {
    const age = daysAgo(conversation.updatedAt, now)
    const index = GROUPS.findIndex(
      (group) => group.maxAge === null || age <= group.maxAge,
    )
    groups[index === -1 ? groups.length - 1 : index].items.push(conversation)
  }
  return groups.filter((group) => group.items.length > 0)
}

/** When, as short as it can be said: 01:58, Mon, 14 Dec. */
export function conversationTime(
  timestamp: number,
  locale: string,
  now: Date = new Date(),
): string {
  const age = daysAgo(timestamp, now)
  const options: Intl.DateTimeFormatOptions =
    age <= 1
      ? { hour: 'numeric', minute: '2-digit' }
      : age <= 6
        ? { weekday: 'short' }
        : { day: 'numeric', month: 'short' }
  return new Intl.DateTimeFormat(locale, options).format(timestamp)
}

export type AssistantConversationListProps = {
  /** Back to the chat, with the row that was picked if one was. */
  onClose: (pickedId?: string) => void
  /** What was typed did not find anything: ask it instead. */
  onAsk: (text: string) => void
  /** Touch targets on the phone, tighter rows in the window. */
  size?: 'sm' | 'md'
  surface?: AssistantRailSurface
}

export function AssistantConversationList({
  onClose,
  onAsk,
  size = 'sm',
  surface = 'dock',
}: AssistantConversationListProps) {
  const { t, i18n } = useTranslation()
  const all = useAssistantConversationsStore((state) => state.conversations)
  const activeId = useAssistantConversationsStore((state) => state.activeId)
  const select = useAssistantConversationsStore((state) => state.select)
  const load = useAssistantConversationsStore((state) => state.load)
  const rename = useAssistantConversationsStore((state) => state.rename)
  const going = useConversationTrash((state) => state.going)
  const runs = useAssistantStore((state) => state.runs)
  const news = useAssistantStore((state) => state.news)
  const preferences = useCloudSyncPreferences()
  const syncing =
    preferences.enabled &&
    (preferences.domains.assistant ?? syncDomainDefault('assistant'))

  const [query, setQuery] = useState('')
  /** The row being renamed. One at a time, so the list holds the id. */
  const [editingId, setEditingId] = useState<string | null>(null)
  /** Where the arrow keys are. */
  const [spotId, setSpotId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // The list can be opened by somebody whose chat never mounted (a gate is
  // in front of it), so it reads the index itself. `load` is idempotent.
  useLayoutEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (surface === 'dock') searchRef.current?.focus({ preventScroll: true })
  }, [surface])

  // A thread nobody has written in is not an earlier conversation.
  const conversations = useMemo(
    () => all.filter((meta) => meta.messageCount > 0),
    [all],
  )
  const digests = useConversationDigests(conversations)

  const needle = query.trim()
  const groups = useMemo(() => {
    const wanted = needle.toLowerCase()
    const found = wanted
      ? conversations.filter(
          (meta) =>
            (meta.title ?? '').toLowerCase().includes(wanted) ||
            (digests.get(meta.id)?.text ?? '').toLowerCase().includes(wanted),
        )
      : conversations
    return groupConversations(found)
  }, [conversations, digests, needle])
  const rows = useMemo(
    () => groups.flatMap((group) => group.items.map((meta) => meta.id)),
    [groups],
  )

  const pick = useCallback(
    (id: string) => {
      if (id !== activeId) {
        select(id)
        track('assistant_conversation_action', {
          action: 'switched',
          count: conversations.length,
          surface,
        })
      }
      onClose(id)
    },
    [activeId, select, conversations.length, surface, onClose],
  )

  // An empty name clears the title rather than storing one, which puts the
  // row back on the placeholder instead of leaving a blank line. Renaming to
  // what it already said writes nothing: the index is the sync payload, and a
  // no-op write would move the thread for every other device too.
  const commitRename = (id: string, raw: string) => {
    setEditingId(null)
    const current = conversations.find((meta) => meta.id === id)
    if (!current) return
    const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TITLE_CHARS)
    const next = trimmed ? trimmed : null
    if (next === current.title) return
    rename(id, next)
    track('assistant_conversation_action', {
      action: 'renamed',
      count: conversations.length,
      surface,
    })
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingId) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (query) setQuery('')
      else onClose()
      return
    }
    const live = rows.filter((id) => !(id in going))
    const at = spotId ? live.indexOf(spotId) : -1
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = live[(at + step + live.length) % live.length]
      if (!next) return
      setSpotId(next)
      listRef.current
        ?.querySelector(`[data-conversation="${CSS.escape(next)}"]`)
        ?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && event.target === searchRef.current) {
      event.preventDefault()
      const target = at >= 0 ? live[at] : needle ? live[0] : undefined
      if (target) pick(target)
      else if (needle && live.length === 0) onAsk(needle)
    } else if (event.key === 'F2' && spotId) {
      event.preventDefault()
      setEditingId(spotId)
    }
  }

  return (
    <div
      className="conversations flex min-h-0 flex-1 flex-col"
      data-size={size}
      onKeyDown={handleKeyDown}
    >
      <div className="conversations-find">
        <button
          type="button"
          onClick={() => onClose()}
          aria-label={t('assistantDock.conversations.back')}
          title={t('assistantDock.conversations.back')}
        >
          <ArrowLeft className="size-[17px]" strokeWidth={2.25} />
        </button>
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSpotId(null)
          }}
          placeholder={t('assistantDock.conversations.find')}
          aria-label={t('assistantDock.conversations.find')}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <div ref={listRef} className="conversations-list no-scrollbar">
        {conversations.length === 0 ? (
          <p className="conversations-none">
            {t('assistantDock.conversations.empty')}
          </p>
        ) : rows.length === 0 ? (
          <div className="conversations-none">
            {t('assistantDock.conversations.nothingFound')}
            <button type="button" onClick={() => onAsk(needle)}>
              {t('assistantDock.conversations.askNow')}
              <ArrowUpRight className="size-4" />
            </button>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.id}>
              <h4>{t(group.labelKey)}</h4>
              <ul>
                {group.items.map((meta, row) => {
                  const digest = digests.get(meta.id) ?? UNREAD
                  const run = runs[meta.id]
                  return meta.id in going ? (
                    <GoneRow
                      key={meta.id}
                      name={meta.title ?? t('assistantDock.conversations.new')}
                      onUndo={() => restoreConversation(meta.id)}
                    />
                  ) : (
                    <ConversationRow
                      key={meta.id}
                      conversation={meta}
                      row={row}
                      digest={digest}
                      state={
                        run
                          ? 'answering'
                          : digest.waiting || news[meta.id] === 'waiting'
                            ? 'waiting'
                            : news[meta.id] === 'answered'
                              ? 'answered'
                              : null
                      }
                      doing={
                        run
                          ? run.phase === 'search'
                            ? t('assistantDock.statusSearching')
                            : run.phase === 'tool'
                              ? t('assistantDock.statusUsingTools')
                              : t('assistantDock.statusThinking')
                          : null
                      }
                      when={conversationTime(meta.updatedAt, i18n.language)}
                      needle={needle}
                      active={meta.id === activeId}
                      spotted={meta.id === spotId}
                      editing={meta.id === editingId}
                      onSpot={() => setSpotId(meta.id)}
                      onSelect={() => pick(meta.id)}
                      onStartEdit={() => setEditingId(meta.id)}
                      onCommitEdit={(value) => commitRename(meta.id, value)}
                      onCancelEdit={() => setEditingId(null)}
                      onDelete={() => {
                        setEditingId(null)
                        trashConversation(meta.id, surface)
                      }}
                    />
                  )
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <AssistantSyncBanner surface={surface} />

      {/* Where these threads actually are, said out loud rather than left to
          a docs page. It tracks the switch, because a line claiming
          device-only while the account is holding a copy would be the one
          piece of copy in the app it is worst to get wrong. */}
      <p className="conversations-where">
        {syncing ? (
          <Cloud className="size-3.5 shrink-0" />
        ) : (
          <MessageSquare className="size-3.5 shrink-0" />
        )}
        {syncing
          ? t('assistantDock.conversations.synced')
          : t('assistantDock.conversations.localOnly')}
      </p>
    </div>
  )
}

// ── One row ──────────────────────────────────────────────────────────

type ConversationRowProps = {
  /** Its place in its group, for the order the rows arrive in. */
  row: number
  conversation: AssistantConversationMeta
  digest: ConversationDigest
  state: 'answering' | 'waiting' | 'answered' | null
  /** What the run is doing, while it runs. */
  doing: string | null
  when: string
  needle: string
  active: boolean
  spotted: boolean
  editing: boolean
  onSpot: () => void
  onSelect: () => void
  onStartEdit: () => void
  onCommitEdit: (value: string) => void
  onCancelEdit: () => void
  onDelete: () => void
}

function ConversationRow({
  row,
  conversation,
  digest,
  state,
  doing,
  when,
  needle,
  active,
  spotted,
  editing,
  onSpot,
  onSelect,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  onDelete,
}: ConversationRowProps) {
  const { t } = useTranslation()
  const name = conversation.title ?? t('assistantDock.conversations.new')
  const at = needle ? name.toLowerCase().indexOf(needle.toLowerCase()) : -1
  const inName =
    at < 0
      ? null
      : {
          before: name.slice(0, at),
          match: name.slice(at, at + needle.length),
          after: name.slice(at + needle.length),
        }
  const inText = needle && !inName ? excerptAround(digest.text, needle) : null
  const tile = (
    <ConversationTile
      topic={digest.topic}
      state={state === 'answered' ? null : state}
      onIris={active}
    />
  )

  // A long press on a touch screen opens the menu and STILL sends a click to
  // the row when the finger lifts. On the phone that click picks the thread
  // and closes the list the menu is drawn inside, so the menu dies in the same
  // gesture that opened it. The row ignores a click that arrives while the
  // menu is up, or in the moment after it closes.
  const [menuOpen, setMenuOpen] = useState(false)
  const menuClosedAt = useRef(0)

  // No menu while the field is open: right-clicking an input should give the
  // browser's own paste menu.
  if (editing) {
    return (
      <li className="conversation" data-editing="">
        <div className="conversation-row">
          {tile}
          <ConversationTitleField
            initial={conversation.title ?? ''}
            placeholder={t('assistantDock.conversations.new')}
            label={t('assistantDock.conversations.nameLabel')}
            onCommit={onCommitEdit}
            onCancel={onCancelEdit}
          />
          <Kbd>Enter</Kbd>
        </div>
      </li>
    )
  }

  const line =
    state === 'answering'
      ? doing
      : state === 'waiting'
        ? t('assistantDock.conversations.waiting')
        : state === 'answered'
          ? t('assistantDock.conversations.answered')
          : null

  return (
    <ContextMenu
      onOpenChange={(open) => {
        setMenuOpen(open)
        if (!open) menuClosedAt.current = Date.now()
      }}
    >
      <ContextMenuTrigger
        render={
          <li
            className="conversation"
            style={{ '--row': Math.min(row, 8) } as React.CSSProperties}
            data-conversation={conversation.id}
            data-active={active ? '' : undefined}
            data-spotted={spotted ? '' : undefined}
            data-state={state ?? undefined}
            onPointerMove={spotted ? undefined : onSpot}
          />
        }
      >
        <button
          type="button"
          className="conversation-row"
          aria-current={active ? 'true' : undefined}
          onClick={() => {
            if (menuOpen || Date.now() - menuClosedAt.current < 400) return
            onSelect()
          }}
        >
          {tile}
          <span className="conversation-words">
            <b>{inName ? <Marked {...inName} /> : name}</b>
            {line ? (
              <small>{line}</small>
            ) : inText ? (
              <small>
                <Marked {...inText} />
              </small>
            ) : null}
          </span>
          <time>
            {state === 'answering'
              ? t('assistantDock.conversations.now')
              : when}
          </time>
        </button>
        <span className="conversation-tools">
          <button
            type="button"
            onClick={onStartEdit}
            aria-label={t('assistantDock.conversations.rename')}
            title={t('assistantDock.conversations.rename')}
          >
            <Pencil className="size-[15px]" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={t('assistantDock.conversations.delete')}
            title={t('assistantDock.conversations.delete')}
          >
            <Trash2 className="size-[15px]" />
          </button>
        </span>
      </ContextMenuTrigger>
      {/* `finalFocus={false}`: the menu hands focus back to its trigger as it
          closes, and that trigger is the row the rename field has just
          replaced. Letting it fire would blur the caret on the frame it
          appeared. */}
      <ContextMenuContent className="w-48" finalFocus={false}>
        <ContextMenuItem onClick={onStartEdit}>
          <Pencil />
          {t('assistantDock.conversations.rename')}
        </ContextMenuItem>
        <ContextMenuItem onClick={onDelete}>
          <Trash2 />
          {t('assistantDock.conversations.delete')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

function Marked({
  before,
  match,
  after,
}: {
  before: string
  match: string
  after: string
}) {
  return (
    <>
      {before}
      <mark>{match}</mark>
      {after}
    </>
  )
}

/** Deleted, with the time it takes to change your mind running out in Undo. */
function GoneRow({ name, onUndo }: { name: string; onUndo: () => void }) {
  const { t } = useTranslation()
  return (
    <li className="conversation">
      <div className="conversation-gone" role="status">
        <Trash2 className="size-[15px] shrink-0" />
        <span title={name}>{t('assistantDock.conversations.deleted')}</span>
        <button type="button" onClick={onUndo}>
          <i style={{ animationDuration: `${UNDO_MS}ms` }} aria-hidden />
          <em>{t('assistantDock.conversations.undo')}</em>
        </button>
      </div>
    </li>
  )
}

/**
 * The rename field. Uncontrolled on purpose: the title is a string the list
 * does not need to see until it is committed, and keystroke state here would
 * rerender every row.
 *
 * Enter and blur commit, Escape reverts. `settled` is what keeps the blur
 * that follows Enter from committing a second time, and Escape's blur from
 * committing at all.
 */
function ConversationTitleField({
  initial,
  placeholder,
  label,
  onCommit,
  onCancel,
}: {
  initial: string
  placeholder: string
  label: string
  onCommit: (value: string) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const settled = useRef(false)

  useEffect(() => {
    const input = ref.current
    if (!input) return
    input.focus()
    input.select()
    // Opened from the context menu, the caret has one competitor: whatever
    // the menu does with focus on its way out. Claiming it again on the
    // next frame costs nothing and settles that race in every browser.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== input) {
        input.focus()
        input.select()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <input
      ref={ref}
      type="text"
      aria-label={label}
      defaultValue={initial}
      placeholder={placeholder}
      maxLength={MAX_TITLE_CHARS}
      className="conversation-name"
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          settled.current = true
          onCommit(event.currentTarget.value)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          settled.current = true
          onCancel()
        }
      }}
      onBlur={(event) => {
        if (settled.current) return
        settled.current = true
        onCommit(event.currentTarget.value)
      }}
    />
  )
}
