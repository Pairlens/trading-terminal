// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useId } from 'react'
import { startBehavior } from '../behaviors.ts'
import { cx, fieldAt, hue as hueClass } from '../classes.ts'
import { ArrowOutIcon, LinuxIcon, MacIcon, WindowsIcon } from './icons.tsx'
import type { ComponentProps, ReactNode } from 'react'

import type { Hue } from '../classes.ts'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { HeadingLevel } from './text.tsx'

/* Site only: the styles of everything in this file ship in site.css. */

export interface FaqItem {
  question: string
  /** Starts with yes, no or the fact. */
  answer: ReactNode
}

export interface FaqProps {
  items: ReadonlyArray<FaqItem>
  /** Items with the same name close each other. */
  name?: string
  as?: HeadingLevel
  className?: string
}

/** Four to eight questions as speech bubbles, each opening its answer in place,
 * one at a time. Never under a heading that is itself a question. */
export function Faq({ items, name, as: Heading = 'h3', className }: FaqProps) {
  const ownName = useId()
  return (
    <div className={cx('pds-faq', className)}>
      {items.map((item, index) => (
        <details
          key={item.question}
          name={name ?? ownName}
          open={index === 0}
          className="pds-faq-item"
        >
          <summary className={hueClass(fieldAt(index))}>
            <Heading className="pds-faq-question">{item.question}</Heading>
          </summary>
          <div className="pds-faq-answer">
            <div>
              {typeof item.answer === 'string' ? (
                <p>{item.answer}</p>
              ) : (
                item.answer
              )}
            </div>
          </div>
        </details>
      ))}
    </div>
  )
}

export interface FactListProps {
  /** Three to five promises, each with the fact that backs it. */
  facts: ReadonlyArray<{ promise: string; proof: ReactNode }>
  className?: string
}

/** Promises as big as headings, each with one sentence of proof under it. */
export function FactList({ facts, className }: FactListProps) {
  return (
    <dl className={cx('pds-facts', className)}>
      {facts.flatMap(({ promise, proof }) => [
        <dt key={promise}>{promise}</dt>,
        <dd key={`${promise} proof`}>{proof}</dd>,
      ])}
    </dl>
  )
}

export interface StepProps extends ComponentProps<'h2'> {
  number: number
  hue?: Hue
  as?: HeadingLevel
}

/** A numbered heading, for something that really happens in order. Features and
 * reasons are not steps. */
export function Step({
  number,
  hue,
  as: Heading = 'h2',
  className,
  children,
  ...rest
}: StepProps) {
  return (
    <Heading
      className={cx(
        'pds-step',
        hueClass(hue ?? fieldAt(number - 1)),
        className,
      )}
      {...rest}
    >
      <span className="pds-step-number">{number}</span>
      {/* The gap is drawn by the layout. The space is for screen readers. */}{' '}
      <span>{children}</span>
    </Heading>
  )
}

const startColumns = (element: HTMLElement | null) =>
  element ? startBehavior('columns', element) : undefined

export interface AssetColumnsProps {
  columns: ReadonlyArray<{
    asset: InstrumentClass
    name: string
    /** One sentence. */
    text: string
    /** The real logos of where you can trade it. */
    children?: ReactNode
  }>
  /** Turns by itself while on screen. Put a `PauseButton` in the same section
   * when it does. */
  auto?: boolean
  className?: string
}

/** The seven asset classes as tall columns, one open at a time. On a phone they
 * are seven rows. */
export function AssetColumns({
  columns,
  auto = false,
  className,
}: AssetColumnsProps) {
  const id = useId()
  return (
    <div
      ref={startColumns}
      data-pds="columns"
      data-auto={auto ? '' : undefined}
      className={cx('pds-columns', className)}
    >
      {columns.map(({ asset, name, text, children }, index) => (
        <div
          key={asset}
          className={cx('pds-column', hueClass(`asset-${asset}`))}
          data-open={index === 0 ? '' : undefined}
        >
          <button
            type="button"
            className="pds-column-button"
            aria-expanded={index === 0}
            aria-controls={`${id}${asset}`}
          >
            <span className="pds-column-name">{name}</span>
          </button>
          <div id={`${id}${asset}`} className="pds-column-body">
            <p className="pds-column-text">{text}</p>
            {children}
          </div>
          {auto && <span className="pds-column-timer" aria-hidden="true" />}
        </div>
      ))}
    </div>
  )
}

export interface DoorProps extends Omit<ComponentProps<'a'>, 'title'> {
  title: ReactNode
  /** The big green one with the arrow. */
  main?: boolean
}

/** One of the two doors. The whole block is the link. */
export function Door({
  title,
  main = false,
  className,
  children,
  ...rest
}: DoorProps) {
  return (
    <a className={cx('pds-door', main && 'pds-door-main', className)} {...rest}>
      <span className="pds-door-title">{title}</span>
      {main ? <ArrowOutIcon className="pds-door-arrow" /> : children}
    </a>
  )
}

export interface LaunchBlockProps {
  browserHref: string
  desktopHref: string
  /** Replaces the desktop door. Charts puts its install command here. */
  children?: ReactNode
  className?: string
}

/** The two doors that close every page, under the bubble "Where do I start?".
 * The words, the colours and the order are the same everywhere. */
export function LaunchBlock({
  browserHref,
  desktopHref,
  children,
  className,
}: LaunchBlockProps) {
  return (
    <div className={cx('pds-launch', className)}>
      <Door main title="Launch in browser" href={browserHref} />
      {children ?? (
        <Door title="Download for desktop" href={desktopHref}>
          <span className="pds-platforms">
            <span>
              <MacIcon />
              Mac
            </span>
            <span>
              <WindowsIcon />
              Windows
            </span>
            <span>
              <LinuxIcon />
              Linux
            </span>
          </span>
        </Door>
      )}
    </div>
  )
}
