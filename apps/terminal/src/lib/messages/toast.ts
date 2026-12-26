// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The short way to say something ordinary.
 *
 *     toast.success(t('…'))
 *     toast.error(t('…'), { description: reason })
 *
 * The shape is sonner's, which is what the terminal used before it had its own
 * messages: the words are the caller's and the look is decided here. Anything
 * with steps, a picture or a fill is said through `say()` directly.
 */
import {
  Check,
  Info,
  LoaderCircle,
  OctagonX,
  TriangleAlert,
} from 'lucide-react'

import { MESSAGE_TROUBLE_MS, hush, say } from './messages-store'
import type { MessageContent } from './messages-store'
import type { ReactNode } from 'react'

export type ToastOptions = Pick<
  MessageContent,
  | 'color'
  | 'home'
  | 'icon'
  | 'needsYou'
  | 'onGone'
  | 'picture'
  | 'pictureShape'
  | 'progress'
  | 'actions'
> & {
  /** The same id replaces the message instead of adding one. */
  id?: string
  description?: ReactNode
  /** In ms. `Infinity` stays until somebody closes it. */
  duration?: number
  action?: { label: ReactNode; onClick: () => unknown }
  /** A second, quieter choice. */
  cancel?: { label: ReactNode; onClick: () => unknown }
}

function speak(
  title: ReactNode,
  options: ToastOptions = {},
  base: Partial<MessageContent> = {},
): string {
  const { id, description, duration, action, cancel, ...rest } = options
  const stays = rest.needsYou || duration === Infinity || base.stays
  const actions = [
    ...(action ? [{ label: action.label, onPress: action.onClick }] : []),
    ...(cancel
      ? [{ label: cancel.label, onPress: cancel.onClick, quiet: true }]
      : []),
  ]
  // Two buttons beside a sentence leave the sentence no room.
  const crowded = actions.length > 1
  return say(
    {
      ...base,
      ...rest,
      title,
      detail: description || undefined,
      actions:
        rest.actions ??
        actions.map((a) => (crowded ? { ...a, below: true } : a)),
      ...(stays ? { stays: true } : {}),
      ...(duration !== undefined && Number.isFinite(duration)
        ? { ms: duration }
        : {}),
    },
    id,
  )
}

function plain(title: ReactNode, options?: ToastOptions): string {
  return speak(title, options, { icon: Info })
}

export const toast = Object.assign(plain, {
  /** Done. */
  success: (title: ReactNode, options?: ToastOptions) =>
    speak(title, options, { icon: Check }),
  info: plain,
  /** It went through, and there is something about it you should know. */
  warning: (title: ReactNode, options?: ToastOptions) =>
    speak(title, options, {
      icon: TriangleAlert,
      color: 'var(--field-gold)',
      ms: MESSAGE_TROUBLE_MS,
    }),
  /** It did not go through. Pass `needsYou` when somebody has to act on it. */
  error: (title: ReactNode, options?: ToastOptions) =>
    speak(title, options, {
      look: 'need',
      icon: OctagonX,
      ms: MESSAGE_TROUBLE_MS,
    }),
  /** Still working. Stays until the same id says how it ended. */
  loading: (title: ReactNode, options?: ToastOptions) =>
    speak(title, options, { icon: LoaderCircle, stays: true }),
  dismiss: (id?: string) => hush(id),
})
