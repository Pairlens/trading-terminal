// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What every page of the settings is built from.
 *
 * A page says what it is about in one big title, and then it is rows, choices
 * and a cream block for the things worth reading twice. The dialog and the
 * phone render the same pages, 896px and about 340px wide, so everything here
 * measures the page (`@container/set`) and never the window.
 */
import { Radio } from '@base-ui/react/radio'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { RadioGroup } from '@pairlens/ui/components/ui/radio-group'

import type { LucideIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

export function SettingsPage({ children }: { children: ReactNode }) {
  return (
    <div className="@container/set w-full animate-in duration-200 ease-settle fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
      {children}
    </div>
  )
}

export function SettingsTitle({
  title,
  description,
}: {
  title: ReactNode
  description?: ReactNode
}) {
  return (
    <header>
      <h2 className="font-display text-[clamp(32px,8.5cqw,50px)] leading-[0.94] font-bold tracking-[-0.06em] text-balance">
        {title}
      </h2>
      {description ? (
        <p className="mt-3 max-w-[640px] text-[15px] leading-[1.42] text-pretty text-muted-foreground">
          {description}
        </p>
      ) : null}
    </header>
  )
}

/** A second subject on the same page. */
export function SettingsBlock({
  title,
  description,
  children,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section className={cn('mt-[30px]', className)}>
      <h3 className="font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em]">
        {title}
      </h3>
      {description ? (
        <p className="mt-[5px] max-w-[680px] text-sm leading-[1.4] text-pretty text-muted-foreground">
          {description}
        </p>
      ) : null}
      {children}
    </section>
  )
}

/** Rows with a hairline between them. The first one has none above it. */
export function SettingsRows({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mt-3 *:first:border-t-0', className)}>{children}</div>
  )
}

export function SettingsRow({
  title,
  description,
  children,
  icon: Icon,
  below,
  labelFor,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  /** The control, on the right. */
  children?: ReactNode
  icon?: LucideIcon
  /** Notes about this row, under its description. */
  below?: ReactNode
  /** The id of the control, so the words switch it too. */
  labelFor?: string
  className?: string
}) {
  const Title = labelFor ? 'label' : 'span'
  return (
    <div
      className={cn(
        'grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 border-t border-key py-2.5',
        className,
      )}
    >
      <div className={cn('min-w-0', Icon && 'flex items-start gap-3')}>
        {Icon ? (
          <Icon
            aria-hidden
            className="mt-0.5 size-[18px] shrink-0 text-muted-foreground"
          />
        ) : null}
        <div className="min-w-0">
          <Title
            htmlFor={labelFor}
            className={cn(
              'block text-[15px] leading-[1.3] font-semibold',
              labelFor && 'cursor-pointer',
            )}
          >
            {title}
          </Title>
          {description ? (
            <span className="block text-[13.5px] leading-[1.36] text-pretty text-muted-foreground">
              {description}
            </span>
          ) : null}
          {below}
        </div>
      </div>
      {children ? (
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {children}
        </div>
      ) : null}
    </div>
  )
}

/** A button beside a row. The one that matters most on a page is `default`. */
export function SettingsButton({
  className,
  variant = 'outline',
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant={variant}
      className={cn(
        'h-[38px] gap-2 rounded-[11px] px-3.5 text-sm font-semibold active:translate-y-0.5',
        variant === 'outline' && 'bg-card hover:bg-key',
        className,
      )}
      {...props}
    />
  )
}

export function SettingsNote({
  icon: Icon,
  tone = 'quiet',
  children,
  className,
}: {
  icon: LucideIcon
  tone?: 'quiet' | 'caution' | 'bad'
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'mt-3.5 flex max-w-[740px] items-start gap-2.5 text-[13.5px] leading-[1.42] text-pretty',
        tone === 'quiet' && 'text-muted-foreground',
        tone === 'caution' && 'text-caution',
        tone === 'bad' && 'text-destructive',
        className,
      )}
    >
      <Icon aria-hidden className="mt-px size-[17px] shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** The one block of a page that is there to be read. */
export function SettingsSay({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'mt-[22px] rounded-2xl bg-solid px-6 pt-[22px] pb-6 text-solid-foreground',
        className,
      )}
    >
      {children}
    </section>
  )
}

// ── Choosing one of a few ───────────────────────────────────────────

/** A radio group whose answers are big enough to say what they mean. */
export function Choices<T extends string>({
  value,
  onChange,
  label,
  disabled,
  className,
  children,
}: {
  value: T
  onChange: (value: T) => void
  label: string
  disabled?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as T)}
      className={cn('mt-3.5 grid gap-2', className)}
    >
      {children}
    </RadioGroup>
  )
}

/** Column counts, by how much room the page has. */
export const TWO_UP = 'grid-cols-[minmax(0,1fr)] @[560px]/set:grid-cols-2'
export const THREE_UP = 'grid-cols-[minmax(0,1fr)] @[640px]/set:grid-cols-3'

export function Choice({
  value,
  title,
  description,
  children,
  before,
  className,
}: {
  value: string
  title?: ReactNode
  description?: ReactNode
  /** Under the words. */
  children?: ReactNode
  /** A drawing above them. */
  before?: ReactNode
  className?: string
}) {
  return (
    <Radio.Root
      value={value}
      className={cn(
        'group/choice relative flex min-w-0 cursor-pointer flex-col items-start rounded-board bg-card px-4 pt-3.5 pb-[15px] text-left transition-[background-color,color,translate] duration-150 outline-hidden select-none hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover active:translate-y-0.5 motion-reduce:transition-none data-checked:bg-primary data-checked:text-primary-foreground data-disabled:pointer-events-none data-disabled:opacity-50',
        className,
      )}
    >
      {before}
      {title ? (
        <b className="font-display text-lg leading-[1.1] font-semibold tracking-[-0.035em]">
          {title}
        </b>
      ) : null}
      {description ? (
        <span className="mt-1.5 text-[13.5px] leading-[1.38] text-pretty text-muted-foreground group-data-checked/choice:text-current">
          {description}
        </span>
      ) : null}
      {children}
    </Radio.Root>
  )
}

/** The same question in one line, for answers that are a word or two. */
export function Segments<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: ReadonlyArray<{ value: T; label: ReactNode }>
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      className={cn(
        'inline-flex w-auto max-w-full gap-0 overflow-x-auto rounded-[11px] bg-card p-[3px] [scrollbar-width:none]',
        // Four words do not fit a phone in most languages, and half a word
        // at an edge hides that there is more.
        options.length === 4 && 'max-md:grid max-md:w-full max-md:grid-cols-2',
        className,
      )}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className="flex h-[30px] shrink-0 cursor-pointer items-center rounded-pick px-[11px] text-[13px] font-medium whitespace-nowrap max-md:h-10 max-md:justify-center text-muted-foreground transition-colors outline-hidden select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-checked:bg-key data-checked:text-foreground"
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  )
}
