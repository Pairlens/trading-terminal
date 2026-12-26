// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Messages: what the terminal says about something that happened while you
 * were looking at something else.
 *
 * What you press yourself is answered where you pressed it (the order button
 * becomes the receipt, a copied key says so on its own button). A message is
 * for the rest: an order that filled, an alert that went off, a workflow that
 * is still running, an update.
 *
 * This file only holds the list. How a message opens, closes and piles up is
 * `components/messages/`, and most call sites go through `toast` in `./toast`,
 * which is the short way to say the ordinary ones.
 */
import { create } from 'zustand'

import type { ComponentType, ReactNode } from 'react'

/**
 * How loud a message is, and what it means.
 *
 * Green and red are for money that moved, orange for an alert you set, and the
 * plain light block for the ones that wait for you. Everything else is `note`,
 * whose tile wears the colour of the page it belongs to.
 */
export type MessageLook = 'note' | 'buy' | 'sell' | 'need' | 'bell'

export type MessageIcon = ComponentType<{
  className?: string
  strokeWidth?: number
}>

export type MessageAction = {
  label: ReactNode
  /** Return `false` to keep the message open after the press. */
  onPress: () => unknown
  /** On its own line under the text, for a label that needs the room. */
  below?: boolean
  /** The second choice next to a filled one. */
  quiet?: boolean
  /** The button empties while there is still time. For an undo. */
  drains?: boolean
}

export type MessageStep = {
  id: string
  label: ReactNode
  state: 'going' | 'done' | 'skipped' | 'failed'
  value?: ReactNode
}

/**
 * Where the thing a message talks about lives, so the message can close into
 * it: a page on the rail, the desktop app's own mark, or a panel by its type
 * (`pane:positions`). A home that is not on the screen is no home, and the
 * message just drops out of sight.
 */
export type MessageHome =
  | 'notifications'
  | 'workflows'
  | 'indicators'
  | 'research'
  | 'bots'
  | 'accounts'
  | 'plugins'
  | 'workspaces'
  | 'workspace-store'
  | 'desktop-app'
  | `pane:${string}`

export type MessageContent = {
  look?: MessageLook
  /** Drawn on the tile when there is no picture. */
  icon?: MessageIcon
  /** The coin, or the chart you just took a picture of. */
  picture?: ReactNode
  /** A coin is round and may spin; a chart is a wide rectangle. */
  pictureShape?: 'coin' | 'wide'
  /** What the tile is painted with, as a CSS colour. Ink goes on top. */
  color?: string
  title: ReactNode
  detail?: ReactNode
  /** The figure on the right, in the numbers' own type. */
  value?: ReactNode
  steps?: Array<MessageStep>
  /** 0 to 100. The message itself fills up. */
  progress?: number
  actions?: Array<MessageAction>
  /** How long it stays, in ms. `stays` wins. */
  ms?: number
  /** Until somebody closes it, or the thing it reports is over. */
  stays?: boolean
  /** Always in front of the news, and read out at once. */
  needsYou?: boolean
  home?: MessageHome
  onGone?: (how: MessageEnd) => void
}

/** Ran out, closed, answered, or thrown off the screen. */
export type MessageEnd = 'time' | 'closed' | 'answered' | 'swiped'

export type Message = MessageContent & {
  id: string
  look: MessageLook
  actions: Array<MessageAction>
  ms: number
  /** Tells two apart that had the same id, one after the other. */
  born: number
  /** Goes up each time its content is replaced. */
  revision: number
  /** Goes up each time its time starts over. */
  clock: number
  /** Set while it closes. It leaves the list when the animation is done. */
  leaving?: MessageEnd
}

export const MESSAGE_MS = 5000
/** Long enough to read a sentence you did not expect. */
export const MESSAGE_TROUBLE_MS = 9000
export const MESSAGE_ALERT_MS = 9000
export const MESSAGE_UNDO_MS = 7000

type MessagesState = {
  /** Newest first, the ones on their way out included. */
  messages: Array<Message>
}

export const useMessagesStore = create<MessagesState>(() => ({ messages: [] }))

let count = 0

function sameWords(a: Message, b: MessageContent): boolean {
  return (
    typeof b.title === 'string' &&
    a.title === b.title &&
    a.detail === b.detail &&
    a.look === (b.look ?? 'note') &&
    !b.steps &&
    b.progress === undefined
  )
}

function find(id: string): Message | undefined {
  return useMessagesStore.getState().messages.find((m) => m.id === id)
}

/**
 * Say something. The same `id` replaces what that message says, in place, so
 * a run or a download is one message that grows and never a second one. The
 * same words twice in a row are one message too: its time starts over.
 */
export function say(content: MessageContent, id?: string): string {
  const { messages } = useMessagesStore.getState()
  const open = id
    ? messages.find((m) => m.id === id && !m.leaving)
    : messages.find((m) => !m.leaving && sameWords(m, content))

  const next: Message = {
    ...content,
    id: open?.id ?? id ?? `message-${++count}`,
    look: content.look ?? 'note',
    actions: content.actions ?? [],
    ms: content.ms ?? MESSAGE_MS,
    born: open?.born ?? ++count,
    revision: (open?.revision ?? 0) + 1,
    clock: (open?.clock ?? 0) + 1,
  }

  useMessagesStore.setState({
    messages: open
      ? messages.map((m) => (m === open ? next : m))
      : // One with this name may still be closing. The new one takes the name.
        [next, ...messages.filter((m) => m.id !== next.id)],
  })
  return next.id
}

/** Change part of a message that is still open. No-op once it is not. */
export function change(id: string, patch: Partial<MessageContent>): void {
  const open = find(id)
  if (!open || open.leaving) return
  const next: Message = {
    ...open,
    ...patch,
    look: patch.look ?? open.look,
    actions: patch.actions ?? open.actions,
    ms: patch.ms ?? open.ms,
    revision: open.revision + 1,
    clock: patch.ms === undefined ? open.clock : open.clock + 1,
  }
  useMessagesStore.setState((s) => ({
    messages: s.messages.map((m) => (m.id === id ? next : m)),
  }))
}

/** Close one, or all of them. */
export function hush(id?: string, how: MessageEnd = 'closed'): void {
  const going = useMessagesStore
    .getState()
    .messages.filter((m) => !m.leaving && (id === undefined || m.id === id))
  if (going.length === 0) return
  const ids = new Set(going.map((m) => m.id))
  useMessagesStore.setState((s) => ({
    messages: s.messages.map((m) =>
      ids.has(m.id) && !m.leaving ? { ...m, leaving: how } : m,
    ),
  }))
  for (const message of going) message.onGone?.(how)
}

/** Take a closed message off the list. The renderer calls this, at the end. */
export function forget(id: string): void {
  useMessagesStore.setState((s) => ({
    messages: s.messages.filter((m) => !(m.id === id && m.leaving)),
  }))
}

/**
 * Press one of a message's buttons. It closes the message, unless the press
 * returned `false` or already made it say something else (an update's button
 * turns the message into the download).
 */
export function answer(id: string, action: MessageAction): void {
  const before = find(id)?.revision
  const kept = action.onPress() === false
  if (kept || find(id)?.revision !== before) return
  hush(id, 'answered')
}
