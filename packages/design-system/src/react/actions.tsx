// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useId } from 'react'
import { button, chip, cx, hue as hueClass, round } from '../classes.ts'
import { PauseIcon, PlayIcon } from './icons.tsx'
import type { ComponentProps, ReactNode } from 'react'

import type { ButtonLook, ButtonSize, ChipLook, Hue } from '../classes.ts'

/** A link when it has somewhere to go, a button otherwise. */
type Pressable =
  | ({ href: string } & ComponentProps<'a'>)
  | ({ href?: undefined } & ComponentProps<'button'>)

export type ButtonProps = ButtonLook & Pressable

/** One solid key and one quieter key. The label says what happens. */
export function Button({ variant, size, className, ...rest }: ButtonProps) {
  const look = cx(button({ variant, size }), className)
  if (rest.href !== undefined) return <a className={look} {...rest} />
  return <button type="button" className={look} {...rest} />
}

export type RoundButtonProps = {
  /** What will happen, in words. The mark alone says nothing to a screen
   * reader. */
  label: string
  size?: ButtonSize
} & Pressable

/** A circle with one drawn mark, on top of something else. */
export function RoundButton({
  label,
  size,
  className,
  ...rest
}: RoundButtonProps) {
  const look = cx(round(size), className)
  if (rest.href !== undefined) {
    return <a className={look} aria-label={label} {...rest} />
  }
  return <button type="button" className={look} aria-label={label} {...rest} />
}

/** Stops whatever moves on its own in the same section. Anything that does must
 * have one of these in sight. The label names the thing: "Pause the asset
 * classes". */
export function PauseButton(props: { label: string; size?: ButtonSize }) {
  return (
    <RoundButton
      {...props}
      className="pds-pause"
      aria-pressed="false"
      data-pds-pause=""
    >
      <PauseIcon />
      <PlayIcon />
    </RoundButton>
  )
}

export type ChipProps = ChipLook &
  ComponentProps<'button'> & {
    /** Whether it is the chosen one. Left out, the chip is a plain action. */
    chosen?: boolean
  }

/** One chip on its own: a filter that goes on and off. For "pick one of these"
 * use `ChipGroup`. */
export function Chip({
  hue,
  size,
  filled,
  calm,
  chosen,
  className,
  ...rest
}: ChipProps) {
  return (
    <button
      type="button"
      className={cx(chip({ hue, size, filled, calm }), className)}
      aria-pressed={chosen}
      {...rest}
    />
  )
}

export interface ChipOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  /** The colour of what it opens. */
  hue?: Hue
  disabled?: boolean
}

export interface ChipGroupProps<T extends string> {
  /** What is being picked, for screen readers. */
  label: string
  options: ReadonlyArray<ChipOption<T>>
  value?: T
  defaultValue?: T
  onValueChange?: (value: T) => void
  /** Form field name. Radios with the same name belong together. */
  name?: string
  size?: ChipLook['size']
  filled?: boolean
  calm?: boolean
  className?: string
}

/** Pick one of these. Real radios, so the arrow keys work and it does its job
 * on a page with no script. */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  size,
  filled,
  calm,
  className,
}: ChipGroupProps<T>) {
  const ownName = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('pds-chips', className)}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={chip({ hue: option.hue, size, filled, calm })}
        >
          <input
            type="radio"
            name={name ?? ownName}
            value={option.value}
            disabled={option.disabled}
            {...(value === undefined
              ? { defaultChecked: option.value === defaultValue }
              : { checked: option.value === value })}
            onChange={() => onValueChange?.(option.value)}
          />
          {option.icon}
          {option.label}
        </label>
      ))}
    </div>
  )
}

export interface SwitchProps extends Omit<
  ComponentProps<'input'>,
  'type' | 'role' | 'size'
> {
  /** One word: the name is part of the control and is crossed out when off. */
  label: ReactNode
  /** A short count or state on the right. */
  note?: ReactNode
  hue?: Hue
}

/** A big switch for a whole asset class or plugin family. Everyday settings
 * keep the small one. */
export function Switch({ label, note, hue, className, ...rest }: SwitchProps) {
  return (
    <label className={cx('pds-switch', hue && hueClass(hue), className)}>
      <input type="checkbox" role="switch" {...rest} />
      <span className="pds-switch-track" aria-hidden="true" />
      <span className="pds-switch-name">{label}</span>
      {note != null && <span className="pds-switch-note">{note}</span>}
    </label>
  )
}

/** Holds the keys of one shortcut. */
export function Keys({ className, ...rest }: ComponentProps<'span'>) {
  return <span className={cx('pds-keys', className)} {...rest} />
}

/** A keyboard key you can press on the page. Say the shortcut in words next to
 * it for the other systems. */
export function Key({ className, ...rest }: ComponentProps<'button'>) {
  return <button type="button" className={cx('pds-key', className)} {...rest} />
}
