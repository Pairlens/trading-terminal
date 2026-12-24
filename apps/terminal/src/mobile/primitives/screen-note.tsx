// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a screen says instead of its content: nothing here, or not right now. */
import { cn } from '@pairlens/ui'
import { BigButton } from './phone-kit'

export function ScreenNote({
  title,
  body,
  action,
  onAction,
  size = 'whole',
}: {
  title: string
  body?: string
  action?: string
  onAction?: () => void
  /** `small` under a heading of the screen, `whole` in place of it. */
  size?: 'whole' | 'small'
}) {
  return (
    <div className={size === 'whole' ? 'py-7' : 'py-5'} role="status">
      <p
        className={cn(
          'font-display leading-[1.05] font-semibold text-balance',
          size === 'whole'
            ? 'text-2xl tracking-[-0.045em]'
            : 'text-lg tracking-[-0.03em]',
        )}
      >
        {title}
      </p>
      {body ? (
        <p className="mt-2.5 text-[15px] leading-normal text-pretty text-quiet">
          {body}
        </p>
      ) : null}
      {action && onAction ? (
        <BigButton className="mt-5" onClick={onAction} tone="solid">
          {action}
        </BigButton>
      ) : null}
    </div>
  )
}
