// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A builder before there is anything in it: bots, indicators, workflows and
 * notifications.
 *
 * Two jobs, in order: say what the page is for in one breath, then hand over
 * something to press. An empty canvas with a "create one" button asks people
 * to invent the first example; a shelf of working ones gives them something to
 * take apart, which is how anybody learns a builder.
 *
 * It lies on the ground itself, with no column around it, because there is no
 * list next to it yet. Where there is one (a history that outlived what made
 * it), the same page gets narrower and stacks.
 */
import { Info, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import type { LucideIcon } from 'lucide-react'
import type { RailSection } from '@/components/chrome/rail-chrome'
import { HEADER_CHIP } from '@/components/chrome/header-chrome'

export type StarterTemplate = {
  id: string
  title: string
  description: string
  /** What it is made of in three or four words each, before the click. */
  chips: Array<string>
}

/** A template as a card shows it. */
export type StarterCard = StarterTemplate & {
  /** Drawn from the template itself, never made up. */
  picture: React.ReactNode
}

export type StarterShelf = {
  label: string
  cards: Array<StarterCard>
  onPick: (id: string) => void
}

export type StarterAction = {
  label: string
  icon?: LucideIcon
  onClick: () => void
}

type StarterEmptyStateProps = {
  /** Whose page it is: the colour a card's plus takes under the mouse. */
  section: RailSection
  title: string
  description: string
  /** The assistant's box, next to the title. */
  ask: React.ReactNode
  shelves: Array<StarterShelf>
  /** The ways in that skip the shelf, at the end of its title. */
  actions: Array<StarterAction>
  /** Where things run, and what that means. It has to be read once. */
  footnote: string
  /**
   * The card whose work is still going, if picking one is not instant. It
   * spins and the rest stop answering, so a second press cannot start a second
   * job while the first is still booting.
   */
  pendingId?: string | null
}

export function StarterEmptyState({
  section,
  title,
  description,
  ask,
  shelves,
  actions,
  footnote,
  pendingId = null,
}: StarterEmptyStateProps) {
  return (
    <div
      className="@container/starter min-h-0 min-w-0 flex-1 overflow-y-auto"
      style={
        { '--section': `var(--section-${section})` } as React.CSSProperties
      }
    >
      <div className="flex min-h-full flex-col gap-2.5">
        <header className="grid gap-x-8 gap-y-2.5 @4xl/starter:min-h-[258px] @4xl/starter:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)]">
          <div className="flex flex-col justify-between gap-6 px-2.5 pt-6 pb-5">
            <h1 className="font-display text-[clamp(38px,4.75cqw,76px)] leading-[0.92] font-bold tracking-[-0.06em] text-balance">
              {title}
            </h1>
            <p className="max-w-[470px] text-[15.5px] leading-[1.45] text-pretty text-muted-foreground">
              {description}
            </p>
          </div>
          {ask}
        </header>

        {shelves.map((shelf, i) => (
          <section
            key={shelf.label}
            className="flex flex-col gap-2.5"
            data-tip={`shelf-${i}`}
          >
            <div className="mt-2 ml-2.5 flex min-h-8 items-center gap-1">
              <h2 className="mr-auto font-display text-2xl leading-none font-semibold tracking-[-0.045em]">
                {shelf.label}
              </h2>
              {i === 0
                ? actions.map(({ label, icon: Icon = Plus, onClick }) => (
                    <button
                      key={label}
                      type="button"
                      className={HEADER_CHIP}
                      disabled={pendingId !== null}
                      onClick={onClick}
                    >
                      <Icon className="size-4" strokeWidth={2.25} />
                      {label}
                    </button>
                  ))
                : null}
            </div>
            <Shelf shelf={shelf} pendingId={pendingId} />
          </section>
        ))}

        <p
          data-tip="starter-note"
          className="mt-auto flex max-w-[980px] gap-2.5 px-2.5 pt-3 pb-1.5 text-[13px] leading-[1.45] text-pretty text-muted-foreground"
        >
          <Info className="mt-px size-[17px] shrink-0" />
          {footnote}
        </p>
      </div>
    </div>
  )
}

/** As many columns as there are cards, once the page is wide enough. */
const COLUMNS: Partial<Record<number, string>> = {
  2: '@xl/starter:grid-cols-2',
  3: '@2xl/starter:grid-cols-3',
  4: '@xl/starter:grid-cols-2 @5xl/starter:grid-cols-4',
  6: '@xl/starter:grid-cols-2 @3xl/starter:grid-cols-3 @6xl/starter:grid-cols-6',
}

function Shelf({
  shelf,
  pendingId,
}: {
  shelf: StarterShelf
  pendingId: string | null
}) {
  const many = shelf.cards.length > 4
  return (
    <div
      className={cn(
        'grid gap-2.5',
        COLUMNS[shelf.cards.length] ??
          '@xl/starter:grid-cols-2 @5xl/starter:grid-cols-3',
      )}
    >
      {shelf.cards.map((card) => (
        <Card
          key={card.id}
          card={card}
          small={many}
          pending={pendingId === card.id}
          disabled={pendingId !== null}
          onPick={() => shelf.onPick(card.id)}
        />
      ))}
    </div>
  )
}

function Card({
  card,
  small,
  pending,
  disabled,
  onPick,
}: {
  card: StarterCard
  small: boolean
  pending: boolean
  disabled: boolean
  onPick: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={pending || undefined}
      onClick={onPick}
      className={cn(
        'starter-card group/card flex cursor-pointer flex-col overflow-hidden rounded-board bg-card text-left outline-hidden transition-[translate,opacity] duration-150 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default motion-safe:enabled:hover:-translate-y-1 motion-safe:enabled:active:translate-y-0.5',
        disabled && !pending && 'opacity-50',
      )}
    >
      {card.picture}
      <span
        className={cn(
          'flex flex-1 flex-col',
          small ? 'px-3.5 pt-3 pb-3.5' : 'px-[17px] pt-[15px] pb-4',
        )}
      >
        <span className="flex gap-2.5">
          <span
            className={cn(
              'mr-auto font-display font-semibold tracking-[-0.04em] text-balance',
              small
                ? 'text-[18.5px] leading-[1.05]'
                : 'text-[21px] leading-[1.05]',
            )}
          >
            {card.title}
          </span>
          <span className="-mt-1 -mr-1 flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-raised transition-colors group-enabled/card:group-hover/card:bg-(--section) group-enabled/card:group-hover/card:text-ink">
            {pending ? (
              <Spinner className="size-4" aria-label={t('common.loading')} />
            ) : (
              <Plus className="size-[17px]" strokeWidth={2.25} />
            )}
          </span>
        </span>
        <span
          className={cn(
            'mt-[7px] text-pretty text-muted-foreground',
            small
              ? 'text-[13px] leading-[1.38]'
              : 'text-[13.5px] leading-[1.38]',
          )}
        >
          {card.description}
        </span>
        {card.chips.length > 0 ? (
          <span className="mt-auto flex flex-wrap gap-[5px] pt-3">
            {card.chips.map((chip) => (
              <span
                key={chip}
                className="rounded-[7px] bg-well px-2 py-1 text-xs leading-tight font-semibold"
              >
                {chip}
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </button>
  )
}
