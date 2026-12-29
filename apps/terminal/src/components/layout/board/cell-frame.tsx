// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The title row of a cell: its name or its tabs, what the panel on top has to
 * say beside it, the close and the grip.
 *
 * It lies over the panel's own box rather than around it, because the panel
 * comes and goes and the row belongs to the place. A name is a tab as soon as
 * there are two of them: the open one is a raised step, its siblings are quiet
 * words beside it.
 */
import { memo, useCallback, useEffect } from 'react'
import { GripVertical, PlugZap, Plus, Variable, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui/lib/utils'
import { EmptyBoard } from './empty-board'
import { HEAD_HEIGHT, opensTabs, placeNames } from './geometry'
import { MOVE_COLOR } from './move-picture'
import { PaneMenu } from './pane-menu'
import { usePaneName } from './pane-name'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import type { Hand, Held } from './hand'
import type { PlacedCell } from './geometry'
import type { PaneInstance } from '@/lib/layout/types'
import type { TabFace } from '@/lib/web-panel/face'
import { PICK, PICK_ICON, PICK_ON } from '@/components/chrome/picks'
import { PageIcon } from '@/components/web-panel/site-logo'
import { useNewWebTab } from '@/components/web-panel/use-new-web-tab'
import { AiSpotlight } from '@/components/assistant-dock/ai-spotlight'
import { getPaneIcon } from '@/lib/layout/pane-icons'
import { useAiSpotlightStore } from '@/stores/ai-spotlight-store'
import { useLayout } from '@/lib/layout/context'
import { useOptionalWorkspaceVariables } from '@/lib/layout/workspace-variables-context'
import { usePaneRegistry } from '@/lib/layout/pane-registry'

/** What you can press in a row without picking it up. */
const PRESSABLE =
  'button, a, input, textarea, select, label, [role="button"], [role="slider"], [role="switch"], [contenteditable="true"]'

/** Pick up everything in the cell, unless you pressed something in it. */
export const grabWith =
  (hand: Hand, paneId: string) => (event: PointerEvent<HTMLElement>) => {
    if ((event.target as Element).closest(PRESSABLE)) return
    hand.press(event.nativeEvent, paneId, false)
  }

const END =
  'flex size-[18px] shrink-0 items-center justify-center rounded-[5px] text-muted-foreground transition-opacity duration-[130ms] ease-out group-data-[over]/frame:opacity-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden'

type CellFrameProps = {
  placed: PlacedCell
  letters: ReadonlyMap<string, number>
  /** What the websites on the board are called. */
  faces: ReadonlyMap<string, TabFace>
  hand: Hand
  /** What is in the hand, when it has to do with this cell. */
  held: Held | null
  /** Its only panel is in the hand, or still flying in. */
  empty: boolean
  slotRef: (cellId: string, element: HTMLElement | null) => void
}

export const CellFrame = memo(function CellFrame({
  placed,
  letters,
  faces,
  hand,
  held,
  empty,
  slotRef,
}: CellFrameProps) {
  const { t } = useTranslation()
  const { dispatch } = useLayout()
  const openPage = useNewWebTab()
  const nameOf = usePaneName()
  const { cell, head } = placed
  const open: PaneInstance | undefined = cell.panes[cell.activeTabIndex]
  const slot = useCallback(
    (element: HTMLElement | null) => slotRef(cell.id, element),
    [slotRef, cell.id],
  )

  if (!open) return <EmptyBoard placed={placed} />

  const label = faces.get(open.id)?.name ?? nameOf(open.type)
  const lead = held?.hold.lead
  const row = placeNames(cell, placed.w, letters, lead)
  // Beside a crowded row the panel's own number would be a third of a word.
  const quiet = head === 'tabs' && row.crowded

  return (
    <div
      className="board-frame group/frame"
      data-cell={cell.id}
      data-joins={held?.target ? '' : undefined}
      data-lit-panel=""
      data-lit-card={`card-${placed.column.id}`}
      data-lit-body={`pane-${open.id}`}
      style={{
        left: placed.x,
        top: placed.y,
        width: placed.w,
        height: placed.h,
      }}
    >
      <div
        data-lit-head={head === 'own' || head === 'none' ? undefined : ''}
        className={cn(
          'flex touch-none items-center gap-2 select-none',
          head === 'own' || head === 'none'
            ? 'absolute top-0 right-0 h-5'
            : 'relative cursor-grab active:cursor-grabbing',
          // A compact strip has no row at all: its ends show over it.
          head === 'none' &&
            'rounded-pick bg-card pl-1 opacity-0 transition-opacity group-data-[over]/frame:opacity-100 focus-within:opacity-100',
          empty && 'invisible',
        )}
        style={{ height: HEAD_HEIGHT[head] || undefined }}
        onPointerDown={grabWith(hand, open.id)}
      >
        {head === 'tabs' && (
          <div
            role="tablist"
            aria-label={label}
            className="relative h-7 shrink-0"
            style={{ width: row.width }}
          >
            {cell.panes.map((pane, index) => (
              <Name
                key={pane.id}
                pane={pane}
                index={index}
                placed={placed}
                face={faces.get(pane.id)}
                place={row.names.get(pane.id)}
                hand={hand}
                held={held}
                moving={held?.hold.paneIds.includes(pane.id) ?? false}
              />
            ))}
          </div>
        )}
        {head === 'tabs' && openPage && !held && opensTabs(cell) && (
          <button
            type="button"
            onClick={() => openPage(cell.id)}
            aria-label={t('webPane.openNew')}
            title={t('webPane.openNew')}
            className={cn(PICK_ICON, '-ml-1.5 hover:bg-well')}
          >
            <Plus />
          </button>
        )}
        {head === 'name' && (
          <PaneMenu
            pane={open}
            cell={cell}
            render={
              <span
                data-message-home={`pane:${open.type}`}
                className="min-w-0 shrink truncate text-[12.5px] leading-5 font-medium tracking-[-0.005em]"
              />
            }
          >
            {label}
          </PaneMenu>
        )}
        {head === 'name' && <Badges pane={open} />}
        {head !== 'own' && head !== 'none' && (
          <>
            <span className="h-full flex-1" />
            {/* Shrinks far faster than the title: in a narrow column the
                metric gives up its room first, and a pane never ends up
                labelled "C..." beside a full sentence of metadata. By this
                much, because a title short of a hundredth of a pixel already
                ends in an ellipsis. */}
            <span
              ref={slot}
              className={cn(
                'flex min-w-0 shrink-[9999] items-center gap-2 overflow-hidden',
                quiet && 'hidden',
              )}
            />
          </>
        )}
        {/* Laid out at rest, invisible at rest. Reserving the box is what
            keeps the trailing metric from twitching as the pointer crosses
            panes. */}
        <button
          type="button"
          onClick={() => dispatch({ type: 'REMOVE_PANE', paneId: open.id })}
          aria-label={t('layout.pane.close', { pane: label })}
          className={cn(END, 'cursor-pointer opacity-0 hover:text-destructive')}
        >
          <X className="size-3" strokeWidth={2.5} />
        </button>
        <PaneMenu
          pane={open}
          cell={cell}
          render={
            <button
              type="button"
              data-grip={open.id}
              aria-label={t('layout.pane.move', { pane: label })}
              className={cn(
                END,
                '-mr-1 cursor-grab touch-none opacity-[0.28] active:cursor-grabbing',
              )}
              onPointerDown={(event) => {
                event.stopPropagation()
                hand.press(event.nativeEvent, open.id, false)
              }}
              onKeyDown={(event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return
                event.preventDefault()
                hand.pickWithKeys(open.id, false)
              }}
            />
          }
        >
          <GripVertical className="size-3" strokeWidth={2.5} />
        </PaneMenu>
      </div>
      {/* One line here is what makes EVERY pane something the assistant can
          point at, current ones and any a plugin adds later. The id is the
          pane type rather than the instance: `pane:chart` is what the model
          reads and reasons about, and two chart panes are one answer to
          "show me the chart". */}
      <AiSpotlight
        id={`pane:${open.type}`}
        label={label}
        description={`The ${label} pane.`}
      />
    </div>
  )
})

/** One name in a row of several. */
function Name({
  pane,
  index,
  placed,
  face,
  place,
  hand,
  held,
  moving,
}: {
  pane: PaneInstance
  index: number
  placed: PlacedCell
  face: TabFace | undefined
  place: { x: number; w: number; icon: boolean } | undefined
  hand: Hand
  held: Held | null
  moving: boolean
}) {
  const { dispatch } = useLayout()
  const nameOf = usePaneName()
  const registry = usePaneRegistry()
  const { cell } = placed
  const label = face?.name ?? nameOf(pane.type)
  const isOpen = cell.activeTabIndex === index
  const Icon = getPaneIcon(registry.getDefinition(pane.type)?.icon)
  const inRow = held?.target?.zone === 'tab'

  // A pane behind another tab is not mounted, so it cannot publish itself as
  // somewhere the assistant can point. Its tab does, with the way to open it.
  const registerTarget = useAiSpotlightStore((state) => state.registerTarget)
  const behind = !isOpen && !held
  useEffect(() => {
    if (!behind) return
    return registerTarget(`tab:${pane.id}`, {
      id: `pane:${pane.type}`,
      label,
      description: `The ${label} pane, behind another tab. Pointing at it opens it.`,
      reveal: () =>
        dispatch({ type: 'SET_ACTIVE_TAB', cellId: cell.id, tabIndex: index }),
    })
  }, [
    behind,
    registerTarget,
    pane.id,
    pane.type,
    label,
    cell.id,
    index,
    dispatch,
  ])

  if (!place) return null

  const openIt = () => {
    if (!isOpen) {
      dispatch({ type: 'SET_ACTIVE_TAB', cellId: cell.id, tabIndex: index })
    }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ') {
      event.preventDefault()
      hand.pickWithKeys(pane.id, true)
      return
    }
    const step =
      event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    const next = step ? cell.panes[index + step] : undefined
    if (!next) return
    event.preventDefault()
    dispatch({
      type: 'SET_ACTIVE_TAB',
      cellId: cell.id,
      tabIndex: index + step,
    })
    event.currentTarget.parentElement
      ?.querySelector<HTMLElement>(`[data-name="${CSS.escape(next.id)}"]`)
      ?.focus()
  }

  const opens = held?.target || held?.left

  return (
    <PaneMenu
      pane={pane}
      cell={cell}
      onOpen={openIt}
      render={
        <button
          type="button"
          role="tab"
          id={`name-${pane.id}`}
          aria-selected={isOpen}
          aria-controls={isOpen ? `pane-${pane.id}` : undefined}
          aria-label={place.icon ? label : undefined}
          title={place.icon ? label : undefined}
          tabIndex={isOpen ? 0 : -1}
          data-name={pane.id}
          data-message-home={`pane:${pane.type}`}
          className={cn(
            'board-name cursor-grab active:cursor-grabbing',
            place.icon ? cn(PICK_ICON, 'px-0') : PICK,
            isOpen && !moving && PICK_ON,
            // A new name is a folder tab on the place it opens.
            moving &&
              '-ml-1 h-[34px] rounded-t-[9px] rounded-b-none pb-1.5 font-semibold',
            moving && (opens ? 'bg-(--move) text-ink' : 'bg-well'),
            // The one in your hand is drawn by the hand.
            moving && inRow && 'invisible',
          )}
          style={{
            left: place.x,
            width: place.w,
            ['--move' as string]: held?.target
              ? MOVE_COLOR.tab
              : MOVE_COLOR.home,
          }}
          onPointerDown={(event) => {
            event.stopPropagation()
            hand.press(event.nativeEvent, pane.id, true)
          }}
          onClick={openIt}
          // The way every browser closes a tab.
          onAuxClick={(event) => {
            if (!face || event.button !== 1) return
            event.preventDefault()
            dispatch({ type: 'REMOVE_PANE', paneId: pane.id })
          }}
          onKeyDown={onKeyDown}
        />
      }
    >
      {face?.url ? (
        <>
          <span data-tab-icon="" className="size-4 shrink-0">
            <PageIcon url={face.url} icon={face.icon} className="size-4" />
          </span>
          {!place.icon && <span className="min-w-0 truncate">{label}</span>}
        </>
      ) : place.icon ? (
        <Icon />
      ) : (
        <span className="min-w-0 truncate">{label}</span>
      )}
    </PaneMenu>
  )
}

/** What a pane follows instead of the page's own instrument. */
function Badges({ pane }: { pane: PaneInstance }) {
  const { t } = useTranslation()
  const def = usePaneRegistry().getDefinition(pane.type)
  const context = useOptionalWorkspaceVariables()
  // Badges show labels, never the variables' internal $names.
  const labelOf = (name: string) =>
    context?.variables.find((variable) => variable.name === name)?.label ?? name
  const override = pane.overrides?.['active-pair'] as
    { pairKey: string } | undefined
  // What is pinned wins over the variable, so that is what the badge says.
  const bound = (['active-pair', 'active-wallet', 'active-timeframe'] as const)
    .map((slot) => (pane.overrides?.[slot] ? undefined : pane.bindings?.[slot]))
    .filter((name) => name !== undefined)

  return (
    <>
      {def?.remote && (
        <Badge>
          <PlugZap className="size-2.5" />
          {t('remotePanel.badge')}
        </Badge>
      )}
      {override && <Badge mono>{override.pairKey}</Badge>}
      {bound.map((name) => (
        <Badge key={name}>
          <Variable className="size-2.5" />
          {labelOf(name)}
        </Badge>
      ))}
    </>
  )
}

/**
 * A binding or override, said as quietly as the row allows.
 *
 * Not `<Badge>` from the UI package: that one carries its own border and
 * padding scale, and at 20px of height a bordered chip is a second box inside
 * a row that is trying to be a line of text.
 */
function Badge({ children, mono }: { children: ReactNode; mono?: boolean }) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-0.5 rounded-[4px] bg-well px-1 text-[11px] leading-[14px] text-muted-foreground',
        mono && 'font-mono tabular-nums',
      )}
    >
      {children}
    </span>
  )
}
