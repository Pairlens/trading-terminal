// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The end of connecting an AI, however it was done. The provider has just
 * jumped into the assistant (`lib/motion/courier.ts`); the assistant's colour
 * spreads from there until it is the whole window, and says so in letters you
 * can read across the room. Leaving, the logo goes where the assistant lives.
 *
 * With a question waiting the window goes by itself, because the answer is
 * already being written behind it. Not for a ChatGPT plan: what it says about
 * the plan is owed to the user, so it stays until they have read it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Monitor } from 'lucide-react'

import {
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { Aside, Go } from './connect-parts'
import { useAiChoice, useLearnModel } from './use-ai-choice'
import { useAiName } from './use-ai-name'
import { openChatGptUsage } from './use-chatgpt'
import type { PluginManifest } from '@pairlens/plugin-system'
import type { RefObject } from 'react'
import type { ByokCapability } from '@/lib/plugins/byok-providers'
import type { Point } from '@/lib/motion/spread'
import { Letters } from '@/components/chrome/letters'
import { pluginIconSrc } from '@/components/plugins/plugin-brand'
import { CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import { fitTitle } from '@/lib/fit-title'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import {
  closeAround,
  dropIn,
  jumpLetters,
  middleWithin,
  spreadFrom,
} from '@/lib/motion/spread'
import { jumpTo, kick } from '@/lib/motion/travel'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

/** The window as it was when the provider landed in the assistant. */
export type ConnectedFrom = Point & { height: number; ground: string }

export function connectedFrom(assistant: Element | null): ConnectedFrom | null {
  const box = assistant?.closest<HTMLElement>('[role="dialog"]')
  if (!assistant || !box) return null
  return {
    ...middleWithin(assistant, box),
    height: box.offsetHeight,
    ground: getComputedStyle(box).backgroundColor,
  }
}

/** Long enough to read the title before the answer takes over. */
const GOES_AFTER_MS = 2600
/** The assistant on the rail, or its tab on a phone. */
const HOME = '[data-assistant-bubble-core], [data-tab-icon="copilot"]'

/** As big as the window has room for: 480px wide, or a phone's width. */
function titleSize(text: string): number {
  const width = Math.min(480, window.innerWidth - 32) - 48
  const size = Math.min(62, width * 0.155)
  return fitTitle(text, { size, width, height: size * 2.7, leading: 0.88 })
}

export function AiConnected({
  manifest,
  capability,
  from,
  forQuestion,
  onLeave,
}: {
  manifest: PluginManifest
  capability: ByokCapability
  /** Null when no window was open for it to happen in. */
  from: RefObject<ConnectedFrom | null>
  /** A question is waiting for this AI. */
  forQuestion: boolean
  onLeave: () => void
}) {
  const { t } = useTranslation()
  const aiName = useAiName()
  const conversation = useAssistantConversationsStore((s) => s.activeId)
  const choice = useAiChoice(conversation)
  useLearnModel(choice)
  const onPlan = manifest.id === CHATGPT_PLUGIN_ID
  const forSearch = capability === 'ai:web-search'
  const model =
    !forSearch && choice?.provider.manifest.id === manifest.id
      ? choice.model.name
      : ''
  const logo = pluginIconSrc(manifest.id, manifest.icon)
  const says = t('aiConnect.done.title', { provider: aiName(manifest) })

  const card = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const assistant = useRef<HTMLSpanElement>(null)
  const mark = useRef<HTMLSpanElement>(null)
  const line = useRef<HTMLSpanElement>(null)
  const leaving = useRef(false)

  useLayoutEffect(() => {
    const box = card.current
    const words = title.current
    const frame = box?.closest<HTMLElement>('[role="dialog"]')
    if (!box || !words || !frame) return
    // Read out, and past any button a second Enter would press.
    words.focus({ preventScroll: true })
    if (prefersReducedMotion()) return

    const was = from.current
    if (was) {
      // The window it happened in grows into this one, still its old colour
      // where the new one has not arrived.
      frame.animate(
        [{ height: `${was.height}px` }, { height: `${frame.offsetHeight}px` }],
        { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)' },
      )
      frame.animate(
        [{ backgroundColor: was.ground }, { backgroundColor: was.ground }],
        { duration: 440 },
      )
    }
    const point = was ?? { x: box.offsetWidth / 2, y: box.offsetHeight / 2 }
    spreadFrom(box, point)
    jumpLetters(words, box, point)
    dropIn(assistant.current, 140)
    dropIn(mark.current, 380)
    line.current?.animate(
      [
        { opacity: 0, translate: '-14px 0', scale: '0.9' },
        { opacity: 1, translate: '3px 0', scale: '1.02', offset: 0.6 },
        { opacity: 1, translate: '0 0', scale: '1' },
      ],
      { duration: 340, delay: 820, easing: 'ease-out', fill: 'backwards' },
    )
    // It swallows what was dropped in.
    const gulp = setTimeout(() => kick(assistant.current, 3), 650)
    return () => clearTimeout(gulp)
  }, [from])

  const leave = useCallback(async () => {
    if (leaving.current) return
    leaving.current = true
    const frame = card.current?.closest<HTMLElement>('[role="dialog"]')
    const home = document.querySelector(HOME)
    if (frame && mark.current && assistant.current && home) {
      await closeAround(frame, assistant.current)
      void jumpTo(mark.current, home, { ms: 460, stay: 0 }).then(() =>
        kick(home, 4),
      )
      frame.style.visibility = 'hidden'
    }
    onLeave()
  }, [onLeave])

  const goes = forQuestion && !onPlan
  useEffect(() => {
    if (!goes) return
    const timer = setTimeout(() => void leave(), GOES_AFTER_MS)
    return () => clearTimeout(timer)
  }, [goes, leave])

  return (
    <div
      className="flex min-h-[372px] flex-col justify-between gap-7 bg-field-iris p-6 text-ink"
      data-testid="ai-connected"
      ref={card}
    >
      <div className="flex min-h-[92px] items-center gap-2.5 pr-8">
        <span aria-hidden className="ai-connected-assistant" ref={assistant}>
          <span ref={mark}>
            {logo ? (
              <img alt="" src={logo} />
            ) : (
              <Monitor className="size-7" strokeWidth={2.25} />
            )}
          </span>
        </span>
        {model ? (
          <span
            className="min-w-0 origin-left rounded-[18px_18px_18px_6px] bg-ink px-4 py-2.5 text-[15px] leading-[1.25] font-semibold text-balance text-cream"
            ref={line}
          >
            {t('aiConnect.settings.answersWith', { model })}
          </span>
        ) : null}
      </div>

      <div>
        <DialogTitle
          className="font-display leading-[0.88] font-bold tracking-[-0.07em] text-balance outline-hidden"
          ref={title}
          style={{ fontSize: titleSize(says) }}
          tabIndex={-1}
        >
          <Letters>{says}</Letters>
        </DialogTitle>
        <DialogDescription className="mt-4 text-[15px] leading-[1.4] font-medium text-pretty text-ink">
          {onPlan ? (
            <>
              <b className="block font-semibold">
                {t('aiConnect.chatgpt.noticeTitle')}
              </b>
              {t('aiConnect.chatgpt.noticeBody')}
            </>
          ) : forSearch ? (
            t('aiConnect.done.search')
          ) : (
            t('aiConnect.done.body')
          )}
        </DialogDescription>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Go onClick={() => void leave()}>
          {t('aiConnect.chatgpt.noticeDone')}
        </Go>
        {onPlan ? (
          <Aside onClick={openChatGptUsage}>
            {t('aiConnect.chatgpt.manageUsage')}
          </Aside>
        ) : null}
      </div>
    </div>
  )
}
