// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who answers, with which model, and how hard it thinks.
 *
 * It comes out of the chip at the top of the assistant and covers the
 * conversation, not the box you write in. Every pick counts at once: the chip
 * says it while you choose, and there is nothing to save.
 *
 * Nothing here can leave you without an AI. A list that does not load and a
 * key that is refused both leave the one in use where it was.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Plus, Search } from 'lucide-react'
import { effortFor } from '@pairlens/shared/ai-models'

import { ChosenModel } from './ai-effort-stairs'
import { modelAside } from './effort-words'
import { Roll, SETTLE, bump, flyLogo, play } from './switch-motion'
import { useAiModelLists, useConnectedAis } from './use-ai-choice'
import { useAiName } from './use-ai-name'
import { openChatGptUsage } from './use-chatgpt'
import type { AiEffort, AiModel } from '@pairlens/shared/ai-models'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'

import type { AiSwitcher } from './use-ai-switcher'
import type { AiChoice } from '@/lib/ai/ai-choice'
import type { ModelRow } from '@/lib/ai/model-rows'
import { PluginBrandTile } from '@/components/plugins/plugin-icon'
import { boxIn } from '@/lib/motion/question-flight'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { aiChoiceOf, pickAiChoice } from '@/lib/ai/ai-choice'
import { isMarketplace, modelRows } from '@/lib/ai/model-rows'
import { AI_PROVIDER_INFO, CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import { track } from '@/lib/analytics-events'
import { modelKey, useAiChoiceStore } from '@/stores/ai-choice-store'
import { useAiSetupStore } from '@/stores/ai-setup-store'

const NO_IDS: Array<string> = []

/** The list scrolls past this, in px. */
const LIST_MAX = { sm: 470, md: 520 }
/** Pulled down further than this, the sheet goes. */
const PULL_AWAY = 80

export type AiSwitchProps = {
  switcher: AiSwitcher
  conversationId: string
  choice: AiChoice
  /** Plugin id of whoever gave the last answer in this conversation. */
  answeredBy: string | null
  /** An answer is being written: what is picked now counts from the next. */
  busy: boolean
  /** `md` is the phone, where it is a sheet over the whole screen. */
  size?: 'sm' | 'md'
  surface: 'dock' | 'mobile'
}

export function AiSwitch({
  switcher,
  conversationId,
  choice,
  answeredBy,
  busy,
  size = 'sm',
  surface,
}: AiSwitchProps) {
  const { t } = useTranslation()
  const aiName = useAiName()
  const { chipRef, close, gone, setRoom } = switcher
  const closing = switcher.phase === 'closing'
  const openSetup = useAiSetupStore((state) => state.open)

  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const tilesRef = useRef<HTMLDivElement>(null)

  const providers = useConnectedAis()
  const lists = useAiModelLists(providers, true)
  const active = choice.provider.manifest.id

  /** A refused key is looked at, never switched to. */
  const [refused, setRefused] = useState<string | null>(null)
  const viewed = refused ?? active
  const viewedAi =
    providers.find((p) => p.manifest.id === viewed) ?? choice.provider
  const name = aiName(viewedAi.manifest)
  const current = aiName(choice.provider.manifest)
  /** A plan is signed in to, so what it refuses is not a key. */
  const signIn = viewed === CHATGPT_PLUGIN_ID
  const list = lists[viewed] as (typeof lists)[string] | undefined
  const models = list?.models ?? []

  const [query, setQuery] = useState('')
  const [older, setOlder] = useState<Record<string, boolean>>({})
  const lately = useAiChoiceStore((state) => state.lately[active]) ?? NO_IDS
  // The rows stay where they are while somebody is picking among them.
  const latelyRef = useRef<Record<string, Array<string>>>({})
  latelyRef.current[active] ??= lately

  const showsKey = refused !== null || Boolean(list?.rejected)
  const market = !showsKey && isMarketplace(models)
  const rows = showsKey
    ? []
    : modelRows({
        current: choice.model,
        models,
        state: list?.state ?? 'loading',
        lately: latelyRef.current[active],
        query,
        showOlder: Boolean(older[active]),
      })

  // ── Picking ───────────────────────────────────────────────────────
  const choose = useCallback(
    (next: AiChoice) => pickAiChoice(next, conversationId),
    [conversationId],
  )

  const chooseModel = (model: AiModel) => {
    if (model.id === choice.model.id) return
    const saved =
      useAiChoiceStore.getState().efforts[modelKey(active, model.id)]
    choose({
      provider: choice.provider,
      model,
      effort: effortFor(model, saved),
    })
  }

  const chooseEffort = useCallback(
    (effort: AiEffort) => choose({ ...choice, effort }),
    [choose, choice],
  )

  /** Which side the new list comes in from, and whose key was refused. */
  const side = useRef(0)
  const before = useRef<AiChoice | null>(null)
  const chooseProvider = (provider: PluginInstance) => {
    const id = provider.manifest.id
    if (id === viewed) return
    const order = providers.map((p) => p.manifest.id)
    side.current = order.indexOf(id) > order.indexOf(viewed) ? 1 : -1
    setQuery('')
    if (listRef.current) listRef.current.scrollTop = 0
    if (lists[id]?.rejected) {
      setRefused(id)
      return
    }
    setRefused(null)
    if (id === active) return
    before.current = choice
    const logo = tilesRef.current?.querySelector<HTMLElement>(
      `[data-ai="${id}"] .ai-logo`,
    )
    const chip = chipRef.current?.querySelector<HTMLElement>('.ai-logo')
    if (chip)
      flyLogo(logo, chip, {
        hide: chip,
        onLanded: () => bump(chipRef.current),
      })
    choose(aiChoiceOf(provider))
  }

  // It was picked before its list came back, and the list says the key is no
  // good. Whoever answered until now goes on doing it.
  const rejected = Boolean(lists[active]?.rejected)
  useEffect(() => {
    if (!rejected || !before.current) return
    const previous = before.current
    before.current = null
    if (previous.provider.manifest.id === active) return
    choose(previous)
    setRefused(active)
  }, [rejected, active, choose])

  // What the visit ended on, once. Every step of the effort is not news.
  const arrived = useRef(choice)
  const latest = useRef(choice)
  latest.current = choice
  useEffect(() => {
    if (!closing) return
    const was = arrived.current
    const now = latest.current
    const plugin_id = now.provider.manifest.id
    const changed =
      was.provider.manifest.id !== plugin_id
        ? 'provider'
        : was.model.id !== now.model.id
          ? 'model'
          : was.effort !== now.effort
            ? 'effort'
            : null
    if (!changed) return
    track('ai_switched', {
      changed,
      plugin_id,
      model: now.model.id,
      ...(now.effort ? { effort: now.effort } : {}),
      surface,
    })
  }, [closing, surface])

  // ── Going away ────────────────────────────────────────────────────
  useEffect(() => {
    if (closing) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (!target || rootRef.current?.contains(target)) return
      if (chipRef.current?.contains(target)) return
      // The window can be dragged by its title without losing this.
      if (target.closest('[data-window-grab]') && !target.closest('button'))
        return
      close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || useAiSetupStore.getState().isOpen) return
      event.preventDefault()
      event.stopPropagation()
      const field = event.target as HTMLElement | null
      if (field instanceof HTMLInputElement && field.value && query) {
        setQuery('')
        return
      }
      close(true)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [closing, close, chipRef, query])

  const setUp = (target: Parameters<typeof openSetup>[0]) => {
    close()
    openSetup({ surface, ...target })
  }

  // ── Keys ──────────────────────────────────────────────────────────
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    const typing = target instanceof HTMLInputElement
    const sideways =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const levels = choice.model.efforts ?? []
    const level = choice.effort ? levels.indexOf(choice.effort) : -1

    if (event.key === 'Enter') {
      if (target.closest('button')) return
      event.preventDefault()
      const first = rows.find((row) => row.kind === 'model')
      if (typing && query.trim() && first) chooseModel(first.model)
      close(true)
      return
    }
    if (sideways && target.closest('.ai-switch-tiles')) {
      const at = providers.findIndex((p) => p.manifest.id === viewed)
      const next = providers[at + sideways] as PluginInstance | undefined
      if (!next) return
      event.preventDefault()
      chooseProvider(next)
      tilesRef.current
        ?.querySelector<HTMLElement>(`[data-ai="${next.manifest.id}"]`)
        ?.focus({ preventScroll: true })
      return
    }
    if (typing && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    if (level >= 0 && !showsKey) {
      const to =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? levels.length - 1
            : sideways
              ? level + sideways
              : null
      if (to !== null) {
        event.preventDefault()
        const next = levels[to] as AiEffort | undefined
        if (next && next !== choice.effort) chooseEffort(next)
        return
      }
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const listed = rows.flatMap((row) =>
        row.kind === 'model' ? [row.model] : [],
      )
      const at = listed.findIndex((model) => model.id === choice.model.id)
      const next = listed[at + (event.key === 'ArrowDown' ? 1 : -1)] as
        AiModel | undefined
      if (!next) return
      chooseModel(next)
      if (!typing) panelRef.current?.focus({ preventScroll: true })
    }
  }

  // ── Movement ──────────────────────────────────────────────────────
  useGlide({
    listRef,
    tilesRef,
    side,
    viewed,
    chosen: showsKey ? null : choice.model.id,
    rows: showsKey ? `refused:${viewed}` : rows.map((row) => row.key).join(),
  })
  useRoom({ panelRef, listRef, size, closing, setRoom })
  useComeAndGo({ rootRef, panelRef, chipRef, size, closing, gone })
  const grip = usePullAway(panelRef, close)

  const plan = active === CHATGPT_PLUGIN_ID && !refused
  const local = AI_PROVIDER_INFO[active]?.local
  const note = showsKey
    ? ''
    : plan
      ? t('aiConnect.chatgpt.usingPlan')
      : busy
        ? t('aiSwitch.note.next')
        : answeredBy && answeredBy !== active
          ? local
            ? t('aiSwitch.note.readsLocal')
            : t('aiSwitch.note.reads', { provider: name })
          : local
            ? t('aiSwitch.note.local')
            : t('aiSwitch.note.everywhere')

  return (
    <div
      ref={rootRef}
      className="ai-switch"
      data-size={size}
      inert={closing}
      data-testid="ai-switch"
    >
      {size === 'md' ? (
        <div className="ai-switch-scrim" onClick={() => close()} />
      ) : null}
      <div
        ref={panelRef}
        className="ai-switch-panel"
        role="dialog"
        aria-label={t('aiSwitch.title')}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {size === 'md' ? (
          <span className="ai-switch-grip" onPointerDown={grip} />
        ) : null}

        <div
          ref={tilesRef}
          className="ai-switch-tiles"
          role="group"
          aria-label={t('aiSwitch.yours')}
        >
          {providers.map((provider) => {
            const { id, name: raw, icon } = provider.manifest
            const title = aiName(provider.manifest)
            const bad = Boolean(lists[id]?.rejected)
            return (
              <button
                key={id}
                type="button"
                data-ai={id}
                data-on={id === viewed ? '' : undefined}
                data-bad={bad ? '' : undefined}
                aria-pressed={id === viewed}
                aria-label={
                  bad ? t('aiSwitch.needsKey', { provider: title }) : title
                }
                title={title}
                onClick={() => chooseProvider(provider)}
              >
                <AiLogo id={id} name={raw} icon={icon} />
                {id === viewed ? <b>{title}</b> : null}
              </button>
            )
          })}
          <button
            type="button"
            className="text-quiet"
            aria-label={t('aiSwitch.connectAnother')}
            title={t('aiSwitch.connectAnother')}
            onClick={() => setUp({ target: 'home' })}
          >
            <Plus className="size-[19px]" strokeWidth={2.25} />
          </button>
        </div>

        {market ? (
          <label className="ai-switch-find">
            <Search className="size-4 shrink-0" strokeWidth={2.25} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                if (listRef.current) listRef.current.scrollTop = 0
              }}
              placeholder={t('aiSwitch.find')}
              aria-label={t('aiSwitch.find')}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        ) : null}

        <ul ref={listRef} className="ai-switch-models no-scrollbar">
          {showsKey ? (
            <li className="ai-switch-refused" data-row="refused">
              <h4>
                {signIn
                  ? t('aiSwitch.refused.signedOut', { provider: name })
                  : t('aiSwitch.refused.title', { provider: name })}
              </h4>
              <p>
                {signIn
                  ? refused
                    ? t('aiSwitch.refused.signedOutBody', { current })
                    : t('aiSwitch.refused.signedOutAlone')
                  : refused
                    ? t('aiSwitch.refused.body', { current })
                    : t('aiSwitch.refused.alone')}
              </p>
              <button
                type="button"
                onClick={() =>
                  setUp({
                    target: signIn ? 'chatgpt' : `provider:${viewed}`,
                  })
                }
              >
                {signIn
                  ? t('aiConnect.providerError.signIn')
                  : t('aiSwitch.refused.fix')}
              </button>
            </li>
          ) : (
            rows.map((row) => (
              <Row
                key={row.key}
                row={row}
                chosen={
                  row.kind === 'model' && row.model.id === choice.model.id
                }
                query={query.trim()}
                priced={market && !query.trim()}
                onPick={chooseModel}
                onOlder={() => setOlder((was) => ({ ...was, [active]: true }))}
                onRetry={() => list?.retry()}
              />
            ))
          )}
          {!showsKey && choice.model.id ? (
            <li className="ai-chosen" data-chosen={choice.model.id}>
              <ChosenModel
                key={modelKey(active, choice.model.id)}
                model={choice.model}
                effort={choice.effort}
                unlisted={choice.unlisted}
                size={size}
                onEffort={chooseEffort}
              />
            </li>
          ) : null}
        </ul>

        <div className="ai-switch-foot">
          <Roll text={note} by={50} />
          <button
            type="button"
            onClick={() => {
              if (!plan) return setUp({ target: 'home' })
              close()
              openChatGptUsage()
            }}
          >
            {plan
              ? t('aiConnect.chatgpt.manageUsage')
              : t('aiProviders.manage')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The logo of an AI, in an element of its own so that it can travel. */
export function AiLogo({
  id,
  name,
  icon,
  size = 26,
}: {
  id: string
  name: string
  icon?: string
  size?: number
}) {
  return (
    <span className="ai-logo" aria-hidden>
      <PluginBrandTile
        id={id}
        name={name}
        src={icon}
        size={size}
        iconSize={size}
      />
    </span>
  )
}

function Row({
  row,
  chosen,
  query,
  priced,
  onPick,
  onOlder,
  onRetry,
}: {
  row: ModelRow
  chosen: boolean
  query: string
  priced: boolean
  onPick: (model: AiModel) => void
  onOlder: () => void
  onRetry: () => void
}): ReactNode {
  const { t } = useTranslation()
  switch (row.kind) {
    case 'model': {
      // The solid block is drawn over this row; it only keeps its place.
      if (chosen) return <li data-row={row.key} data-place="" />
      const aside = modelAside(row.model, t)
      return (
        <li data-row={row.key}>
          <button
            type="button"
            className="ai-model"
            onClick={() => onPick(row.model)}
          >
            <b>{row.model.name}</b>
            {aside ? (
              <span className={aside.price ? 'font-mono' : undefined}>
                {aside.text}
              </span>
            ) : null}
          </button>
        </li>
      )
    }
    case 'heading':
      return (
        <li data-row={row.key} className="ai-models-heading">
          <b>
            {row.heading === 'lately'
              ? t('aiSwitch.lately')
              : row.heading === 'newest'
                ? t('aiSwitch.newest')
                : row.heading === 'current'
                  ? t('aiSwitch.inUse')
                  : t('aiSwitch.noneFound', { query })}
          </b>
          {row.heading === 'lately' && priced ? (
            <span>{t('aiSwitch.pricePer')}</span>
          ) : null}
        </li>
      )
    case 'older':
      return (
        <li data-row={row.key}>
          <button type="button" className="ai-model-older" onClick={onOlder}>
            {t('aiSwitch.older', { count: row.count })}
            <ChevronDown className="size-[15px]" strokeWidth={2.25} />
          </button>
        </li>
      )
    case 'loading':
      return (
        <li data-row={row.key} className="ai-model-loading">
          <i />
        </li>
      )
    case 'failed':
      return (
        <li data-row={row.key} className="ai-models-failed">
          <p>{t('aiSwitch.failed')}</p>
          <button type="button" onClick={onRetry}>
            {t('aiSwitch.again')}
          </button>
        </li>
      )
  }
}

// ── Movement ─────────────────────────────────────────────────────────

/**
 * The list is one list to whoever looks at it, whatever changed under it.
 * What was already there glides to its new place, what is new comes in from
 * the side it was asked for from, and the solid block is a single thing that
 * moves from one model to the next.
 */
function useGlide({
  listRef,
  tilesRef,
  side,
  viewed,
  chosen,
  rows,
}: {
  listRef: React.RefObject<HTMLUListElement | null>
  tilesRef: React.RefObject<HTMLDivElement | null>
  side: React.RefObject<number>
  viewed: string
  chosen: string | null
  /** Changes whenever the rows do. */
  rows: string
}): void {
  const places = useRef<Map<string, number> | null>(null)
  const block = useRef<{ top: number; height: number; id: string } | null>(null)
  const drawn = useRef({ rows, chosen })

  // Every commit, because a longer sentence makes the block taller. Only what
  // moved is animated, so most of them do nothing.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const place = list.querySelector<HTMLElement>('[data-place]')
    const solid = list.querySelector<HTMLElement>('.ai-chosen')
    const items = list.querySelectorAll<HTMLElement>('[data-row]')
    // The row that was the place until now is an ordinary one again.
    for (const item of items) if (item !== place) item.style.height = ''
    if (place && solid) {
      place.style.height = `${solid.offsetHeight}px`
      solid.style.top = `${place.offsetTop}px`
    }
    if (solid) solid.style.visibility = place ? '' : 'hidden'

    const was = places.current
    const wasBlock = block.current
    const now = new Map<string, number>()
    for (const item of items) now.set(item.dataset.row ?? '', item.offsetTop)
    places.current = now
    block.current =
      solid && place && chosen
        ? { top: place.offsetTop, height: solid.offsetHeight, id: chosen }
        : null

    const same = drawn.current.rows === rows && drawn.current.chosen === chosen
    drawn.current = { rows, chosen }
    if (same || !was || prefersReducedMotion()) return
    const from = side.current
    side.current = 0

    const next = block.current
    if (solid && next) {
      if (!wasBlock || (from !== 0 && wasBlock.id !== next.id)) {
        play(
          solid,
          [
            { transform: `translateX(${from * 30}px)`, opacity: 0.2 },
            { transform: 'none', opacity: 1 },
          ],
          300,
        )
      } else if (wasBlock.top !== next.top || wasBlock.id !== next.id) {
        play(
          solid,
          [
            { top: `${wasBlock.top}px`, height: `${wasBlock.height}px` },
            { top: `${next.top}px`, height: `${next.height}px` },
          ],
          wasBlock.id === next.id ? 320 : 360,
        )
      }
    }

    let fresh = 0
    for (const item of items) {
      if (item === place) continue
      const top = was.get(item.dataset.row ?? '')
      if (top === undefined) {
        play(
          item,
          [
            {
              transform: from
                ? `translateX(${from * 30}px)`
                : 'translateY(14px)',
              opacity: 0,
            },
            { transform: 'none', opacity: 1 },
          ],
          300,
          { delay: Math.min(fresh++, 8) * 26 },
        )
      } else if (Math.abs(top - item.offsetTop) > 1) {
        play(
          item,
          [
            { transform: `translateY(${top - item.offsetTop}px)` },
            { transform: 'none' },
          ],
          340,
        )
      }
    }
  })

  // The chosen model is always in view, also after an arrow key.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const list = listRef.current
      const place = list?.querySelector<HTMLElement>('[data-place]')
      if (!list || !place) return
      const end = place.offsetTop + place.offsetHeight
      if (
        place.offsetTop < list.scrollTop ||
        end > list.scrollTop + list.clientHeight
      )
        list.scrollTop = Math.max(0, place.offsetTop - 50)
    })
    return () => cancelAnimationFrame(frame)
  }, [listRef, chosen, viewed])

  // The open tile is the wide one, and the others make way for it.
  const lefts = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const tiles = tilesRef.current
    if (!tiles) return
    const was = lefts.current
    lefts.current = new Map()
    // Many AIs on a narrow screen: the row scrolls to whoever is open.
    const open = tiles.querySelector<HTMLElement>('[data-on]')
    if (open && tiles.scrollWidth > tiles.clientWidth)
      tiles.scrollLeft =
        open.offsetLeft - (tiles.clientWidth - open.offsetWidth) / 2
    for (const tile of tiles.children as Iterable<Element> &
      HTMLCollectionOf<HTMLElement>) {
      const key = tile.dataset.ai ?? '+'
      lefts.current.set(key, tile.offsetLeft)
      const left = was.get(key)
      if (left !== undefined && Math.abs(left - tile.offsetLeft) > 1)
        play(
          tile,
          [
            { transform: `translateX(${left - tile.offsetLeft}px)` },
            { transform: 'none' },
          ],
          300,
        )
    }
    if (was.size > 0)
      play(
        tiles.querySelector('[data-on] b'),
        [{ opacity: 0 }, { opacity: 1 }],
        220,
        { delay: 80 },
      )
  }, [tilesRef, viewed])
}

/** Ask for as much room as there is to show, and glide there on the phone. */
function useRoom({
  panelRef,
  listRef,
  size,
  closing,
  setRoom,
}: {
  panelRef: React.RefObject<HTMLDivElement | null>
  listRef: React.RefObject<HTMLUListElement | null>
  size: 'sm' | 'md'
  closing: boolean
  setRoom: (room: number) => void
}): void {
  const last = useRef<number | null>(null)
  useLayoutEffect(() => {
    const panel = panelRef.current
    const list = listRef.current
    if (!panel || !list || closing) return
    let rows = 0
    for (const row of list.querySelectorAll<HTMLElement>('[data-row]'))
      rows = Math.max(rows, row.offsetTop + row.offsetHeight)
    let room = Math.min(rows, LIST_MAX[size])
    for (const child of panel.children as Iterable<Element> &
      HTMLCollectionOf<HTMLElement>) {
      const style = getComputedStyle(child)
      room += parseFloat(style.marginTop) + parseFloat(style.marginBottom)
      if (child !== list) room += child.offsetHeight
    }
    room = Math.ceil(room)
    const was = last.current
    if (was === room) return
    last.current = room
    if (size === 'md') {
      panel.style.height = `${room}px`
      if (was !== null)
        play(panel, [{ height: `${was}px` }, { height: `${room}px` }], 340, {
          easing: 'cubic-bezier(.3,1.04,.4,1)',
        })
    }
    setRoom(room)
  })
}

/** Out of the chip and back into it. On the phone, up from the bottom. */
function useComeAndGo({
  rootRef,
  panelRef,
  chipRef,
  size,
  closing,
  gone,
}: {
  rootRef: React.RefObject<HTMLDivElement | null>
  panelRef: React.RefObject<HTMLDivElement | null>
  chipRef: React.RefObject<HTMLButtonElement | null>
  size: 'sm' | 'md'
  closing: boolean
  gone: () => void
}): void {
  useLayoutEffect(() => {
    const root = rootRef.current
    const panel = panelRef.current
    const chip = chipRef.current
    if (!root || !panel) return

    const folded = () => {
      if (!chip) return 'inset(0 0 100% 0)'
      const box = boxIn(root, chip)
      const right = root.offsetWidth - box.left - box.width
      return `inset(0px ${right}px 100% ${box.left}px round 10px)`
    }
    const unfolded = 'inset(0px 0px 0px 0px round 0px)'

    if (!closing) {
      panel.focus({ preventScroll: true })
      if (size === 'md') {
        play(
          root.querySelector('.ai-switch-scrim'),
          [{ opacity: 0 }, { opacity: 1 }],
          220,
        )
        play(
          panel,
          [{ transform: 'translateY(100%)' }, { transform: 'none' }],
          380,
          { easing: 'cubic-bezier(.2,1.02,.3,1)' },
        )
      } else {
        play(root, [{ clipPath: folded() }, { clipPath: unfolded }], 320, {
          easing: 'cubic-bezier(.3,.9,.3,1)',
        })
        const tile = panel.querySelector<HTMLElement>('[data-on] .ai-logo')
        if (tile)
          flyLogo(chip?.querySelector<HTMLElement>('.ai-logo'), tile, {
            hide: tile,
          })
      }
      const items = panel.querySelectorAll('[data-row]:not([data-place])')
      items.forEach((item, index) =>
        play(
          item,
          [
            { transform: 'translateY(16px)', opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
          320,
          { delay: 60 + Math.min(index, 8) * 28 },
        ),
      )
      play(
        panel.querySelector('.ai-chosen'),
        [
          { transform: 'translateY(16px) scale(.97)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        320,
        { delay: 70 },
      )
      return
    }

    const end = () => {
      gone()
      bump(chip)
    }
    const fold =
      size === 'md'
        ? play(
            panel,
            [
              { transform: panel.style.transform || 'none' },
              { transform: 'translateY(100%)' },
            ],
            260,
            { easing: 'cubic-bezier(.5,0,.8,.5)', fill: 'both' },
          )
        : play(root, [{ clipPath: unfolded }, { clipPath: folded() }], 270, {
            easing: 'cubic-bezier(.5,0,.2,1)',
            fill: 'both',
          })
    if (size === 'md')
      play(
        root.querySelector('.ai-switch-scrim'),
        [{ opacity: 1 }, { opacity: 0 }],
        220,
        { fill: 'both' },
      )
    if (!fold) {
      gone()
      return
    }
    fold.onfinish = end
    return () => {
      fold.onfinish = null
    }
  }, [closing])
}

/** Pull the phone's sheet down by its grip. */
function usePullAway(
  panelRef: React.RefObject<HTMLDivElement | null>,
  close: () => void,
) {
  return useCallback(
    (event: React.PointerEvent) => {
      const panel = panelRef.current
      if (!panel) return
      const start = event.clientY
      let pulled = 0
      const move = (at: PointerEvent) => {
        pulled = Math.max(0, at.clientY - start)
        panel.style.transform = `translateY(${pulled}px)`
      }
      const end = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
        if (pulled > PULL_AWAY) {
          close()
          return
        }
        panel.style.transform = ''
        play(
          panel,
          [{ transform: `translateY(${pulled}px)` }, { transform: 'none' }],
          260,
          { easing: SETTLE },
        )
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
    },
    [panelRef, close],
  )
}
