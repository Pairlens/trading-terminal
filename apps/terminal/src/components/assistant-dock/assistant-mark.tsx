// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'

/**
 * The assistant: a solid speech bubble with its tail at the bottom left.
 *
 * Always iris, in all 18 themes. Iris is spent on nothing else on a board, so
 * one colour means one thing: this is the assistant, or something it did.
 *
 * `busy` shows three ink dots taking turns, which is what somebody writing
 * looks like everywhere else. Under reduced motion they just sit there.
 */
export function AssistantMark({
  size = 20,
  busy = false,
  className,
}: {
  size?: number
  busy?: boolean
  className?: string
}) {
  const dot = Math.max(2, Math.round(size * 0.14))
  return (
    <span
      aria-hidden
      data-busy={busy ? '' : undefined}
      className={cn(
        'assistant-mark flex shrink-0 items-center justify-center bg-field-iris text-ink',
        className,
      )}
      style={{
        width: size,
        height: size,
        gap: Math.max(1.5, size * 0.07),
        borderRadius: `${size / 2}px ${size / 2}px ${size / 2}px ${size * 0.16}px`,
      }}
    >
      {busy &&
        [0, 1, 2].map((i) => (
          <i
            key={i}
            className="assistant-mark-dot rounded-full bg-current"
            style={{ width: dot, height: dot, animationDelay: `${i * 140}ms` }}
          />
        ))}
    </span>
  )
}
