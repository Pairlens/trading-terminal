// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant asking the user something, as a card in the thread.
 *
 * `ask_user` is the one tool with no `execute`: the model's turn ends on the
 * call, this card renders its options, and the answer the user taps becomes
 * the tool result that lets the run continue. That is the difference between
 * a builder that decides your timeframe for you and one that asks.
 *
 * Typing in the composer answers it too — the panel routes a typed message to
 * the pending question rather than sending it as a new turn, so ignoring the
 * buttons is a valid way to answer rather than a way to strand the run.
 */
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export type AssistantQuestionOption = {
  label: string
  description?: string
}

export function AssistantQuestionCard({
  question,
  options,
  answer,
  onAnswer,
}: {
  question: string
  options: Array<AssistantQuestionOption>
  /** Set once answered — the card then reads back as a record of the choice. */
  answer: string | null
  onAnswer: (answer: string) => void
}) {
  const { t } = useTranslation()

  if (answer !== null)
    return (
      <div className="px-1.5">
        <p className="text-[14.5px] leading-[1.42]">{question}</p>
        <p className="mt-1.5 flex items-center gap-2 text-[14px] font-semibold">
          <Check className="size-4 shrink-0" strokeWidth={2.25} />
          {t('assistant.youAnswered', { answer })}
        </p>
      </div>
    )

  return (
    // Cream, like everything that waits for you.
    <div className="rounded-[18px] bg-solid px-2.5 pt-3.5 pb-2.5 text-solid-foreground">
      <p className="px-1.5 font-display text-[21px] leading-[1.12] font-semibold tracking-[-0.035em] text-balance">
        {question}
      </p>
      {options.length > 0 && (
        <div className="mt-3 grid gap-1">
          {options.map((option) => (
            <button
              key={option.label}
              type="button"
              className="grid min-h-[42px] cursor-pointer content-center rounded-[12px] bg-solid-foreground/8 px-3.5 py-2 text-left transition-colors hover:bg-solid-foreground/14"
              onClick={() => onAnswer(option.label)}
            >
              <span className="text-[14px] font-semibold">{option.label}</span>
              {option.description && (
                <span className="text-[13px] leading-snug opacity-75">
                  {option.description}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      <p className="px-1.5 pt-2.5 text-[12.5px] opacity-75">
        {options.length > 0
          ? t('assistant.questionHint')
          : t('assistant.questionHintOpen')}
      </p>
    </div>
  )
}

/**
 * Read the card's props off a streaming tool part. The input arrives a token
 * at a time, so anything here can be half-written or missing entirely.
 */
export function readQuestion(input: Record<string, unknown> | undefined): {
  question: string
  options: Array<AssistantQuestionOption>
} {
  const question = typeof input?.question === 'string' ? input.question : ''
  const raw = Array.isArray(input?.options) ? input.options : []
  const options: Array<AssistantQuestionOption> = []
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue
    const { label, description } = entry as Record<string, unknown>
    if (typeof label !== 'string' || label.length === 0) continue
    options.push({
      label,
      description: typeof description === 'string' ? description : undefined,
    })
  }
  return { question, options }
}
