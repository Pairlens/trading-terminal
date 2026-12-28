// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A sentence of a report. The companies, funds and coins in it can be pressed,
 * which opens the chart, and rested on for a closer look.
 */
import { useId } from 'react'
import { Link } from '@tanstack/react-router'
import { cn } from '@pairlens/ui'
import type { ComponentProps, ReactNode } from 'react'

import type { AskInstrument } from '@/lib/research/ask'
import type { Mention, Piece } from '@/lib/research/names'
import { chartLinkProps } from '@/lib/market-ref/link'
import { comeBackTo } from '@/components/research-page/names/come-back'
import { countName } from '@/components/research-page/names/count'
import { useNames } from '@/components/research-page/names/use-names'
import { useResearchShell } from '@/components/research-page/shell'
import { InstrumentMark } from '@/components/research-page/thing'

/**
 * Whatever it is written on, when it can be opened. On a computer the closer
 * look opens beside it, on a phone it is what a tap gives.
 */
function OneLink({
  one,
  of,
  children,
  ...rest
}: {
  one: AskInstrument
  /** The key of its name. Without one there is nothing to look closer at. */
  of?: string
  children: ReactNode
  className?: string
  'data-side'?: string
  'data-said'?: string
}) {
  const { lookAt, openChart, phone } = useResearchShell()
  const id = useId()
  const { ref } = one
  return (
    <Link
      {...chartLinkProps(ref)}
      {...rest}
      {...(of ? { 'data-peek': `${id} ${of}`, 'data-peek-word': '' } : {})}
      data-peek-link=""
      onClick={(event) => {
        if (phone) {
          event.preventDefault()
          if (of && lookAt) {
            countName('look', ref.cls)
            lookAt(one)
            return
          }
        }
        countName('chart', ref.cls)
        if (phone) openChart(ref)
        else comeBackTo(event.currentTarget)
      }}
    >
      {children}
    </Link>
  )
}

export function NameLink({
  of,
  children,
  ...rest
}: Omit<ComponentProps<typeof OneLink>, 'one' | 'of'> & { of: string }) {
  const one = useNames()?.known.get(of)
  return one ? (
    <OneLink {...rest} one={one} of={of}>
      {children}
    </OneLink>
  ) : (
    children
  )
}

/** The name in a sentence, with its picture and its symbol. */
function Name({
  mention: { name, symbol, text, thing },
  size,
}: {
  mention: Mention
  /** Of its picture. Without one it looks like the words around it. */
  size: number | null
}) {
  const one = useNames()?.known.get(thing.key)
  if (!one) return text
  if (size === null)
    return (
      <OneLink className="rs-name" one={one} of={thing.key}>
        {text}
      </OneLink>
    )
  const [first, ...rest] = (name ?? symbol ?? text).split(/(?<=\s)/)
  return (
    <OneLink className="rs-name" data-said="" one={one} of={thing.key}>
      {/* The picture never stands alone at the end of a line. */}
      <span className="whitespace-nowrap">
        <span className="rs-name-mark">
          <InstrumentMark of={one} size={size} />
        </span>
        {first.trimEnd()}
      </span>
      {rest.length > 0 ? ` ${rest.join('')}` : null}
      {name && symbol ? <i> {symbol}</i> : null}
    </OneLink>
  )
}

/** A picture next to words of 13 to 15 pixels. */
export const MARK = 16

export const said = (
  pieces: ReadonlyArray<Piece>,
  size: number | null = MARK,
): ReactNode =>
  pieces.map((piece, i) =>
    typeof piece === 'string' ? (
      piece
    ) : (
      <Name key={i} mention={piece} size={size} />
    ),
  )

export function Say({
  children,
  size = MARK,
}: {
  children: string
  /** Null in a title, which has a look of its own. */
  size?: number | null
}) {
  const names = useNames()
  return names ? said(names.read(children), size) : children
}

/** The name of a row: its symbol says which one it is. */
export function RowName({
  children,
  className,
  symbol,
}: {
  children: string
  className?: string
  symbol?: string
}) {
  const key = symbol?.toUpperCase() ?? ''
  if (!useNames()?.known.has(key)) return <Say size={null}>{children}</Say>
  return (
    <NameLink className={cn('rs-name', className)} of={key}>
      {children}
    </NameLink>
  )
}

/** One of a list of them, on its own ground. */
export function NameChip({ one }: { one: AskInstrument }) {
  const names = useNames()
  // The outcome of an event has a chart, and no card.
  const [of] =
    [...(names?.known ?? [])].find(([, known]) => known === one) ?? []
  return (
    <OneLink className="rs-part" one={one} of={of}>
      <InstrumentMark of={one} size={20} />
      {one.name}
    </OneLink>
  )
}
