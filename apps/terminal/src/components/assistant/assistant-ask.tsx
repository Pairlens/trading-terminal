// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant's box on a builder's empty page: say what you want, and it
 * gets built.
 *
 * It ranks above the shelf on purpose. A template teaches the shape of a
 * thing; the assistant builds the one somebody actually asked for.
 *
 * Typing opens nothing. Enter, the arrow or a suggestion does, and what opens
 * is the assistant's own window with the words already sent: there is one
 * assistant in the app, and this is a door to it rather than a second one.
 */
import { useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Kbd } from '@pairlens/ui/components/ui/kbd'

import type { AssistantSurface } from '@/lib/assistant/assistant-tools'
import { askAssistant } from '@/stores/assistant-store'

/** Three things worth asking for, per page. The first is the placeholder. */
const IDEA_KEYS: Record<AssistantSurface, Array<string>> = {
  indicators: [
    'assistant.starterIdeaIndicator1',
    'assistant.starterIdeaIndicator2',
    'assistant.starterIdeaIndicator3',
  ],
  bots: [
    'assistant.starterIdeaBot1',
    'assistant.starterIdeaBot2',
    'assistant.starterIdeaBot3',
  ],
  workflows: [
    'assistant.starterIdeaWorkflow1',
    'assistant.starterIdeaWorkflow2',
    'assistant.starterIdeaWorkflow3',
  ],
  notifications: [
    'assistant.starterIdeaAlert1',
    'assistant.starterIdeaAlert2',
    'assistant.starterIdeaAlert3',
  ],
}

const BODY_KEY: Record<AssistantSurface, string> = {
  indicators: 'assistant.starterBodyIndicators',
  bots: 'assistant.starterBodyBots',
  workflows: 'assistant.starterBodyWorkflows',
  notifications: 'assistant.starterBodyNotifications',
}

export function AssistantAsk({ surface }: { surface: AssistantSurface }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const ideas = IDEA_KEYS[surface].map((key) => t(key))
  const ready = text.trim().length > 0

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!ready) {
      inputRef.current?.focus()
      return
    }
    askAssistant(text.trim(), { typed: true })
    setText('')
  }

  return (
    <section
      aria-label={t('assistant.title')}
      className="flex flex-col rounded-[30px] rounded-bl-lg bg-field-iris px-6 pt-6 pb-[22px] text-ink"
    >
      <h2 className="font-display text-[clamp(28px,2.65cqw,40px)] leading-[0.95] font-bold tracking-[-0.055em]">
        {t('assistant.starterTitle')}
      </h2>
      <p className="mt-2 mb-5 max-w-[560px] text-[14.5px] leading-[1.4] font-medium text-pretty">
        {t(BODY_KEY[surface])}
      </p>
      <form
        onSubmit={submit}
        className="mt-auto flex h-[60px] items-center gap-2.5 rounded-[17px] bg-ink pr-2 pl-[18px] text-cream has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink"
      >
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={ideas[0]}
          aria-label={t('assistant.starterTitle')}
          className="min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-cream/60"
        />
        {ready ? (
          <span
            aria-hidden
            className="hidden shrink-0 items-center gap-1.5 text-[13px] font-medium text-cream/60 @2xl/starter:flex"
          >
            <Kbd>Enter</Kbd>
            {t('assistant.starterEnter')}
          </span>
        ) : null}
        <button
          type="submit"
          aria-label={t('assistant.buildWithAi')}
          data-ready={ready ? '' : undefined}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px] rounded-bl-[5px] bg-field-iris text-ink outline-hidden transition-transform duration-200 ease-knob focus-visible:ring-2 focus-visible:ring-cream active:scale-95 data-ready:scale-[1.07]"
        >
          <ArrowUp className="size-[21px]" strokeWidth={2.5} />
        </button>
      </form>
      <ul className="mt-2.5 flex flex-wrap gap-[7px]">
        {ideas.map((idea) => (
          <li key={idea}>
            <button
              type="button"
              onClick={() => askAssistant(idea)}
              className="h-[34px] cursor-pointer rounded-[11px] bg-ink/13 px-[13px] text-[13.5px] font-semibold whitespace-nowrap outline-hidden transition-colors hover:bg-ink/22 focus-visible:ring-2 focus-visible:ring-ink"
            >
              {idea}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
