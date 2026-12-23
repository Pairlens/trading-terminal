// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '../../lib/utils'

/** One key: small caps on a solid lower edge that goes down when the control
 * around it is pressed. */
const KEY_CAP =
  "bg-key text-foreground font-display inline-flex h-[18px] min-w-[19px] items-center justify-center rounded-[calc(var(--radius)*5/12)] px-[5px] text-[11px] leading-none font-semibold shadow-[0_2px_0_var(--lip)] transition-[transform,box-shadow] duration-100 in-[button:active]:translate-y-0.5 in-[button:active]:shadow-[0_0_0_var(--lip)] [&_svg:not([class*='size-'])]:size-3"

/** `⌘⇧K` and `Ctrl+Shift+K` are three keys each, and get drawn as three. */
function keysOf(shortcut: string): Array<string> {
  const apple = /^([⌃⌥⇧⌘]+)(.+)$/u.exec(shortcut)
  if (apple) return [...apple[1], apple[2]]
  if (shortcut.length < 2) return [shortcut]
  // `Ctrl++` ends in the plus key itself.
  const parts = shortcut.split(/\+(?!$)/)
  return parts.every(Boolean) ? parts : [shortcut]
}

function Kbd({ className, children, ...props }: React.ComponentProps<'kbd'>) {
  const keys = typeof children === 'string' ? keysOf(children) : null
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex w-fit items-center gap-[3px] pb-0.5 select-none',
        className,
      )}
      {...props}
    >
      {keys ? (
        keys.map((key, index) => (
          <kbd key={`${index}${key}`} className={KEY_CAP}>
            {key}
          </kbd>
        ))
      ) : (
        <kbd className={KEY_CAP}>{children}</kbd>
      )}
    </kbd>
  )
}

function KbdGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn('gap-1 inline-flex items-center', className)}
      {...props}
    />
  )
}

export { Kbd, KbdGroup }
