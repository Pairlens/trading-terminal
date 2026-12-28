// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report is about, as a picture: a coin, a company, a few of them. */
import { Hash, Layers } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@pairlens/ui'
import type { CSSProperties } from 'react'

import type { AskAbout, AskInstrument } from '@/lib/research/ask'
import { PairLogo, logoPlate } from '@/components/pair-picker/pair-avatar'
import { baseOf } from '@/lib/research/subject'
import { useNames } from '@/components/research-page/names/use-names'

const BOX = 'size-(--s) text-[length:calc(var(--s)*0.3)]'
const sized = (size: number) => ({ '--s': `${size}px` }) as CSSProperties

/** A company and a collection are tiles, everything else is a coin. */
const shapeOf = (cls: string) =>
  cls === 'stocks' || cls === 'nft' || cls === 'prediction'
    ? 'rounded-[26%]'
    : 'rounded-full'

export function InstrumentMark({
  of: { ref, name, iconUrl },
  size,
  className,
}: {
  of: AskInstrument
  size: number
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const shape = cn(BOX, shapeOf(ref.cls), className)
  return (
    <span className="inline-flex shrink-0" style={sized(size)} title={name}>
      {iconUrl && !failed ? (
        <img
          src={iconUrl}
          alt=""
          className={cn('object-cover', logoPlate(ref.cls), shape)}
          onError={() => setFailed(true)}
        />
      ) : (
        <PairLogo
          base={baseOf(ref)}
          assetClass={ref.cls}
          market={ref.market}
          className={shape}
        />
      )}
    </span>
  )
}

/** The one with this symbol. A token's own id is an address, so its name counts. */
export function memberBySymbol(
  members: ReadonlyArray<AskInstrument>,
  symbol: string | undefined,
): AskInstrument | undefined {
  const wanted = symbol?.toUpperCase()
  return wanted
    ? members.find(
        ({ ref, name }) =>
          baseOf(ref).toUpperCase() === wanted || name.toUpperCase() === wanted,
      )
    : undefined
}

/** Somebody a page named, who may have no chart here: the letters, or a logo. */
export function SymbolMark({
  symbol,
  name,
  members = [],
  size,
}: {
  symbol?: string
  name: string
  members?: ReadonlyArray<AskInstrument>
  size: number
}) {
  const names = useNames()
  const known =
    memberBySymbol(members, symbol) ??
    names?.known.get(symbol?.toUpperCase() ?? '')
  if (known) return <InstrumentMark of={known} size={size} />
  return (
    <span className="inline-flex shrink-0" style={sized(size)}>
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-[26%] bg-key font-semibold text-foreground',
          BOX,
        )}
        aria-hidden
      >
        {(symbol || name).slice(0, 4)}
      </span>
    </span>
  )
}

export function AboutMark({
  about,
  size,
  className,
}: {
  about: AskAbout
  size: number
  className?: string
}) {
  if (about.kind === 'one')
    return <InstrumentMark of={about} size={size} className={className} />
  const Icon = about.kind === 'group' ? Layers : Hash
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center [&>svg]:size-[62%]',
        BOX,
        className,
      )}
      style={sized(size)}
      aria-hidden
    >
      <Icon strokeWidth={2.2} />
    </span>
  )
}

/** The first few of them, side by side. */
export function MembersMark({
  members,
  size,
  most = 6,
}: {
  members: ReadonlyArray<AskInstrument>
  size: number
  most?: number
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center"
      style={{ gap: size / 6 }}
    >
      {members.slice(0, most).map((member) => (
        <InstrumentMark
          key={`${member.ref.cls}:${member.ref.market}:${member.ref.id}`}
          of={member}
          size={size}
        />
      ))}
    </span>
  )
}
