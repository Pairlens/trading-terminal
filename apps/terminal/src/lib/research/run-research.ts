// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Research on one instrument, from the first read to the finished report.
 *
 * 1. What the terminal knows, by the kind of instrument (evidence.ts), and at
 *    the same time a first round of searches (web.ts). No model yet.
 * 2. A model looks at that and goes after what is missing (look-further.ts).
 * 3. Another request writes it (report-prompt.ts). It has no tools at all.
 * 4. Links to pages that nobody read come out again (known-links.ts).
 *
 * Any of it can come up empty. A report needs something to go on, a chart or a
 * page, and says what it did not have.
 *
 * All of it runs here, on the AI the user connected: the plugins supply a
 * model and a search and nothing else.
 */
import { streamText } from 'ai'

import { buildReadingTools, gatherEvidence, knownName } from './evidence'
import { keepKnownLinks } from './known-links'
import { lookFurther } from './look-further'
import { buildReportInstructions, buildReportPrompt } from './report-prompt'
import { Library, firstSearch, parseWebSearchResponse } from './web'
import type { AiEffort } from '@pairlens/shared/ai-models'
import type {
  InferenceMessage,
  InferenceStreamEvent,
} from '@pairlens/shared/plugin-types'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { LanguageModel, LanguageModelUsage } from 'ai'
import type { Findings } from './look-further'
import type { ResearchSubject } from './subject'
import type { ResearchSource } from './web'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import { resolveAiChoice } from '@/lib/ai/ai-choice'
import { NO_AI_PROVIDER_MESSAGE } from '@/lib/ai/messages'
import { resolveWebSearch } from '@/lib/ai/web-search'

/** What it is doing, for whoever waits. */
export type ResearchStep = 'reading' | 'following' | 'writing'

export type ResearchReport = {
  name: string
  report: string
  sources: Array<ResearchSource>
}

export type RunResearchOptions = {
  deps: AssistantDeps
  subject: ResearchSubject
  /** What the user wants to know above all, in their words. */
  question?: string
  /** The language they write in, by its English name. */
  language?: string
  /** Their own note about how they trade, from Settings. */
  howITrade?: string
  onStep?: (step: ResearchStep) => void
  /** Once per request, as each one ends. A web search is billed apart. */
  onUsage?: (usage: LanguageModelUsage) => void
  abortSignal?: AbortSignal
}

const NOTHING_FOUND: Findings = { notes: '', facts: [] }

export async function runResearch({
  deps,
  subject,
  question,
  language,
  howITrade,
  onStep,
  onUsage,
  abortSignal,
}: RunResearchOptions): Promise<ResearchReport> {
  const ai = deps.ai ?? resolveAiChoice(deps.pluginManager)
  if (!ai) throw new Error(NO_AI_PROVIDER_MESSAGE)
  const stopIfAsked = () => {
    if (abortSignal?.aborted) throw new Error('Aborted')
  }

  onStep?.('reading')
  const tools = buildReadingTools(deps)
  const library = new Library()
  const search = resolveWebSearch(deps.pluginManager, ai)
  const gathering = gatherEvidence(deps, tools, subject, abortSignal)
  // A token or an event is only an address until somebody says its name.
  const name = knownName(subject) ?? (await gathering).name
  const [evidence, found] = await Promise.all([
    gathering,
    search
      ?.run(firstSearch(subject, name, question), abortSignal)
      .catch((error: unknown) => {
        console.warn('[research] the first searches failed:', error)
      }),
  ])
  library.add(parseWebSearchResponse(found))
  library.add(evidence.news)
  stopIfAsked()
  if (evidence.facts.length === 0 && library.size === 0)
    throw new Error(`Nothing could be read about ${subject.id}.`)

  // Awaited: the bundled providers load their AI SDK on first use rather
  // than at boot, so the model arrives a promise the first time round.
  const model = (await ai.provider.getLanguageModel?.('research', {
    model: ai.model.id || undefined,
  })) as LanguageModel | null | undefined

  onStep?.('following')
  const findings = model
    ? await lookFurther({
        model,
        effort: ai.effort,
        subject,
        evidence,
        library,
        tools,
        search,
        question,
        onUsage,
        signal: abortSignal,
      })
    : NOTHING_FOUND
  stopIfAsked()

  onStep?.('writing')
  const instructions = buildReportInstructions(subject, {
    language,
    howITrade,
  })
  const prompt = buildReportPrompt(
    subject,
    evidence,
    findings,
    library,
    question,
  )
  const written = model
    ? await write(model, ai.effort, instructions, prompt, {
        onUsage,
        abortSignal,
      })
    : await writeThroughPlugin(ai.provider, instructions, prompt, {
        context: deps.pluginManager.getContext(),
        abortSignal,
      })
  if (!written.trim())
    throw new Error('The AI provider returned an empty report')

  const sources = library.sources()
  return {
    name: evidence.name,
    report: keepKnownLinks(written, sources),
    sources,
  }
}

async function write(
  model: LanguageModel,
  effort: AiEffort | null,
  instructions: string,
  prompt: string,
  { onUsage, abortSignal }: Pick<RunResearchOptions, 'onUsage' | 'abortSignal'>,
): Promise<string> {
  // streamText does not throw a provider's error into the stream: it ends it
  // empty and hands the error to onError. Kept, so that a failed report says
  // why it failed.
  let failure: unknown = null
  const result = streamText({
    model,
    reasoning: effort ?? undefined,
    instructions,
    prompt,
    abortSignal,
    onError: ({ error }) => {
      failure = error
    },
  })
  let report = ''
  for await (const words of result.textStream) report += words
  if (failure)
    throw failure instanceof Error ? failure : new Error(String(failure))
  onUsage?.(await result.usage)
  return report
}

/** For an AI plugin from outside that offers no model, only answers. */
function writeThroughPlugin(
  provider: PluginInstance,
  instructions: string,
  prompt: string,
  {
    context,
    abortSignal,
  }: {
    context: ReturnType<AssistantDeps['pluginManager']['getContext']>
    abortSignal?: AbortSignal
  },
): Promise<string> {
  const messages: Array<InferenceMessage> = [
    { role: 'system', content: instructions },
    { role: 'user', content: prompt },
  ]
  const request = {
    capability: 'ai:inference' as const,
    params: { messages },
    context,
  }
  const subscribe = provider.subscribe?.bind(provider)
  if (!subscribe)
    return provider
      .execute(request)
      .then((answer) => (answer as { content?: string } | null)?.content ?? '')

  return new Promise<string>((resolve, reject) => {
    let report = ''
    const unsubscribe = subscribe(request, (raw) => {
      const event = raw as InferenceStreamEvent
      if (event.type === 'text-delta') report += event.text
      else if (event.type === 'finish') resolve(report)
      else if (event.type === 'error') reject(new Error(event.message))
    })
    abortSignal?.addEventListener('abort', () => {
      unsubscribe()
      reject(new Error('Aborted'))
    })
  })
}
