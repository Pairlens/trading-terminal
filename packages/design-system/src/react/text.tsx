// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cx, ground, type } from '../classes.ts'
import type { ComponentProps, ReactNode } from 'react'

import type { GroundName } from '../classes.ts'

export type HeadingLevel = 'h1' | 'h2' | 'h3' | 'h4'

export interface GroundProps extends ComponentProps<'section'> {
  on: GroundName
  /** Leaves a section's room around the content. */
  band?: boolean
  as?: 'section' | 'div' | 'header' | 'footer' | 'aside' | 'article'
}

/** What a section stands on. Text, bubbles and buttons inside follow it. */
export function Ground({
  on,
  band = false,
  as: Tag = 'section',
  className,
  ref,
  ...rest
}: GroundProps) {
  return (
    <Tag
      ref={ref as never}
      className={cx(ground(on, band ? 'band' : undefined), className)}
      {...rest}
    />
  )
}

export interface AnswerProps extends Omit<ComponentProps<'h2'>, 'children'> {
  /** What a person would ask out loud. Left out when WE ask THEM: then the
   * question is the answer-sized text and there is no bubble. */
  question?: ReactNode
  /** Two to four words that settle it. */
  children: ReactNode
  as?: HeadingLevel
  /** Once on the whole site ("No catch."), and on top of a store. */
  largest?: boolean
}

/** A question in a bubble with a huge answer under it: the heading of almost
 * every section. Both are one heading, so they are read out together. */
export function Answer({
  question,
  children,
  as: Tag = 'h2',
  largest = false,
  className,
  ...rest
}: AnswerProps) {
  return (
    <Tag className={cx(type.heading, className)} {...rest}>
      {question != null && <span className={type.bubble}>{question}</span>}
      {question != null && ' '}
      <span className={largest ? type.answerLargest : type.answer}>
        {children}
      </span>
    </Tag>
  )
}

/** A bubble with no answer of its own under it, like "Where do I start?" above
 * the two doors. */
export function Bubble({ className, ...rest }: ComponentProps<'span'>) {
  return <span className={cx(type.bubble, className)} {...rest} />
}

export interface TitleProps extends ComponentProps<'h2'> {
  as?: HeadingLevel
}

/** A heading with no question. In the terminal: dialogs and orders, and the
 * largest size allowed next to a live price. */
export function Title({ as: Tag = 'h2', className, ...rest }: TitleProps) {
  return <Tag className={cx(type.title, className)} {...rest} />
}

/** The paragraph under an answer. */
export function Lead({ className, ...rest }: ComponentProps<'p'>) {
  return <p className={cx(type.lead, className)} {...rest} />
}
