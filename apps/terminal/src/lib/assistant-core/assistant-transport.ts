// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The assistant's agentic loop ─────────────────────────────────────
//
// Runs entirely client-side, in the same process as the terminal. The
// resolved ai:inference plugin supplies a model and nothing else, which
// is what lets a tool reach straight into a mounted pane instead of
// round-tripping through a server that is not allowed to see any of it.
//
// Everything the model is given is read at send time, and the tool
// gating is re-read at every step: the user can navigate mid-run, and
// the assistant should notice.
//
// What is sent is built to be sent again. A run is up to 28 requests and
// each one repeats everything before it, so the order is: tools, a system
// prompt that never changes, the conversation word for word as it went out
// last time, and only then anything new. See conversation-prefix.ts.

import {
  convertToModelMessages,
  isStepCount,
  streamText,
  toUIMessageStream,
  wrapLanguageModel,
} from 'ai'

import { formatMarketRef } from '@pairlens/shared/market-ref'
import { buildAssistantSystemPrompt, buildTurnState } from './assistant-brain'
import { ConversationPrefix } from './conversation-prefix'
import { guideText, guidesFor } from './guides'
import { buildMemoryTools, saidAndAsked } from './memory-tools'
import {
  buildScreenContextBlock,
  buildSurfaceActionBlock,
  refOnScreen,
} from './screen-context'
import {
  buildOpenToolsTool,
  describedTools,
  guidesHandedOver,
  toolSetOf,
  toolSetsOnScreen,
  toolSetsUsed,
} from './tool-sets'
import {
  CHART_ACTION_TOOL_NAMES,
  activeToolsFor,
  buildAssistantToolSet,
} from './tools'
import type { AssistantPersona } from './assistant-brain'
import type { AssistantDeps } from './tool-deps'
import type { OpenToolsOutput, ToolSetId } from './tool-sets'
import type {
  ChatTransport,
  LanguageModel,
  LanguageModelUsage,
  ToolSet,
  UIMessage,
  UIMessageChunk,
} from 'ai'
import type { TraderNotes } from '@/lib/ai/trader-notes'
import type { AssistantMemory } from '@/lib/assistant-memory/memory'
import { NO_NOTES } from '@/lib/ai/trader-notes'
import {
  NOTHING_REMEMBERED,
  buildMemoryBlock,
} from '@/lib/assistant-memory/memory-block'
import { NO_MEMORY, isUsedIn } from '@/lib/assistant-memory/memory'
import { track } from '@/lib/analytics-events'
import {
  NO_AI_PROVIDER_MESSAGE,
  NO_TOOL_MODEL_MESSAGE,
} from '@/lib/ai/messages'
import { answererOf } from '@/lib/ai/answered-by'
import { readAnswerUsage, withRequest } from '@/lib/ai/answer-usage'
import { resolveAiChoice, settleAiChoice } from '@/lib/ai/ai-choice'
import { bringsOutsideText, readOutsideText } from '@/lib/copilot/outside-text'
import { providerErrorMessage } from '@/lib/ai/provider-error'

/**
 * Higher than the copilot's old 16. One turn now legitimately spans
 * "read the chart, pull two timeframes, write a script, validate it,
 * backtest, deploy" and cutting that off mid-way leaves the user with
 * half a thing.
 */
const MAX_STEPS = 28

const CHART_TOOLS = new Set<string>(CHART_ACTION_TOOL_NAMES)

export class AssistantTransport implements ChatTransport<UIMessage> {
  private readonly prefixes = new Map<string, ConversationPrefix>()

  constructor(
    private readonly opts: {
      /** Read at send time so the tools see the terminal as it is now. */
      getDeps: () => AssistantDeps
      getPersona: () => AssistantPersona
      /** What the user told the assistant about themselves. */
      getNotes: () => TraderNotes
      /** What they agreed to have remembered. Left out, there is no memory. */
      getMemory?: () => AssistantMemory
    },
  ) {}

  sendMessages: ChatTransport<UIMessage>['sendMessages'] = async (options) => {
    const deps = this.opts.getDeps()
    const ai = resolveAiChoice(deps.pluginManager, options.chatId)
    if (!ai) {
      throw new Error(NO_AI_PROVIDER_MESSAGE)
    }
    settleAiChoice(options.chatId, ai)
    const { provider } = ai

    // Awaited: the bundled providers load their AI SDK on first use rather
    // than at boot, so the model arrives a promise the first time round.
    const model = await provider.getLanguageModel?.('chat', {
      model: ai.model.id || undefined,
    })
    if (!model) {
      // No silent text-only degradation. An assistant that can see the
      // terminal but cannot act in it would narrate work it never did,
      // which is worse than saying plainly that it needs a real model.
      throw new Error(NO_TOOL_MODEL_MESSAGE)
    }

    const persona = this.opts.getPersona()
    track('assistant_message_sent', {
      provider: provider.manifest.id,
      persona,
      model:
        typeof model === 'object' && 'modelId' in model
          ? String(model.modelId)
          : String(model),
      ...(ai.effort ? { effort: ai.effort } : {}),
    })

    const prefix = this.prefixOf(options.chatId)
    const { messages } = options
    const memory = this.opts.getMemory?.()
    const hasMemory = memory ? isUsedIn(memory, options.chatId) : false
    // Started from nothing means without the notes as well.
    const fromNothing = memory?.without.includes(options.chatId) ?? false
    prefix.keepOnly(messages)
    prefix.handedOver = guidesHandedOver(messages)
    for (const set of [...toolSetsOnScreen(deps), ...toolSetsUsed(messages)])
      prefix.sets.add(set)

    // The question gets the screen it was asked over. Asked again, it gets
    // the screen as it is now; picked up after an answered card, it is still
    // the same question and keeps what it had.
    const question = messages
      .filter((message) => message.role === 'user')
      .at(-1)
    if (question) {
      if (options.trigger === 'regenerate-message') prefix.forget(question.id)
      if (!prefix.turn(question.id)) {
        const guides = guidesFor(
          prefix.sets,
          deps.getWorkbench() !== null,
        ).filter((key) => !prefix.knowsGuide(key))
        // Switched off halfway, the list it was told before is over as well.
        const remembered = memory
          ? tellMemory(hasMemory ? memory : NO_MEMORY, deps, prefix)
          : null
        prefix.setTurn(question.id, {
          guides,
          memory: remembered,
          state: buildTurnState({
            memory: remembered,
            screen: buildScreenContextBlock(deps.registry),
            surfaceActions: buildSurfaceActionBlock(deps.registry, (name) => {
              const set = toolSetOf(name)
              return set === null || prefix.sets.has(set)
            }),
            venues: deps
              .getMarketData()
              ?.availableMarkets.map((market) => market.marketId),
            guides: guides.flatMap((key) => guideText(key) ?? []),
          }),
        })
      }
    }

    // Picked up after a card was answered, it is still the same answer.
    let used = readAnswerUsage(messages.at(-1))
    const count = (usage: LanguageModelUsage) => {
      used = withRequest(used, usage, ai)
    }

    let readOutside = readOutsideText(messages)

    const tools: ToolSet = {
      ...buildOpenToolsTool({
        guideText,
        open: (sets) => this.openSets(prefix, sets),
      }),
      ...buildAssistantToolSet({
        ...deps,
        ai,
        onUsage: count,
        readOutside: () => readOutside,
        fromNothing,
      }),
      ...(hasMemory
        ? buildMemoryTools({
            ...deps,
            conversationId: options.chatId,
            messages,
          })
        : {}),
    }
    const toolNames = Object.keys(tools)

    const result = streamText({
      model: onlyDescribing(model as LanguageModel, prefix.sets),
      // One word for every provider; each plugin says it its own way.
      reasoning: ai.effort ?? undefined,
      instructions: buildAssistantSystemPrompt(
        persona,
        fromNothing ? NO_NOTES : this.opts.getNotes(),
        hasMemory,
      ),
      messages: await convertToModelMessages(prefix.apply(messages), { tools }),
      tools,
      // Re-read per step: a navigation in step 2 should put the chart
      // tools back on the table for step 3.
      prepareStep: ({ steps }) => {
        // Before the model is asked again, with what it has just read.
        for (const { toolName, output } of steps.at(-1)?.toolResults ?? [])
          readOutside ||= bringsOutsideText(toolName, output)
        const now = this.opts.getDeps()
        // A set with a guide waits for `open_tools`, which hands both over.
        for (const set of toolSetsOnScreen(now))
          if (guidesFor([set], false).length === 0) prefix.sets.add(set)
        // A model may call a tool it was not told about: it has seen the
        // name before, or it guessed right. The call works, and its set comes
        // along for the next one.
        for (const call of steps.at(-1)?.toolCalls ?? []) {
          const set = toolSetOf(call.toolName)
          if (!set || prefix.sets.has(set)) continue
          prefix.sets.add(set)
          track('assistant_tool_set_opened', { set, asked: false })
        }
        return { activeTools: activeToolsFor(now, toolNames, CHART_TOOLS) }
      },
      stopWhen: [
        isStepCount(MAX_STEPS),
        ({ steps }) => saidAndAsked(steps.at(-1)),
      ],
      onStepEnd: (step) => {
        for (const call of step.toolCalls) {
          track('assistant_tool_used', { tool: call.toolName })
        }
      },
      abortSignal: options.abortSignal,
    })

    return toUIMessageStream({
      stream: result.stream,
      tools,
      messageMetadata: ({ part }) => {
        if (part.type === 'start')
          return {
            ai: answererOf(ai),
            ...(readOutside ? { readOutside } : {}),
          }
        if (part.type === 'finish-step') {
          count(part.usage)
          return used ? { usage: used } : undefined
        }
        if (part.type === 'finish' && part.finishReason === 'content-filter')
          return { declined: true }
        return undefined
      },
      onError: providerErrorMessage,
    }).pipeThrough(withoutProviderParts())
  }

  reconnectToStream: ChatTransport<UIMessage>['reconnectToStream'] = async () =>
    null

  private prefixOf(chatId: string): ConversationPrefix {
    const known = this.prefixes.get(chatId)
    if (known) return known
    const fresh = new ConversationPrefix()
    this.prefixes.set(chatId, fresh)
    return fresh
  }

  private openSets(
    prefix: ConversationPrefix,
    asked: Array<ToolSetId>,
  ): OpenToolsOutput {
    for (const set of asked) {
      if (!prefix.sets.has(set))
        track('assistant_tool_set_opened', { set, asked: true })
      // Last in line again, for when there are too many to describe.
      prefix.sets.delete(set)
      prefix.sets.add(set)
    }
    const deps = this.opts.getDeps()
    const guides = guidesFor(asked, deps.getWorkbench() !== null).filter(
      (key) => !prefix.knowsGuide(key),
    )
    for (const key of guides) prefix.handedOver.add(key)
    return {
      opened: asked,
      guides,
      ...(asked.includes('chart') && !deps.getChart()
        ? {
            note: 'The chart tools need a chart on screen. Open one with open_instrument and they are there on the next step.',
          }
        : {}),
    }
  }
}

/** The list, when it is not the one the model was told last. */
function tellMemory(
  memory: AssistantMemory,
  deps: AssistantDeps,
  prefix: ConversationPrefix,
): string | null {
  const screen = refOnScreen(deps)
  const told = prefix.toldMemory()
  const list =
    buildMemoryBlock(memory, screen && formatMarketRef(screen), Date.now()) ??
    // All of it was forgotten since, so the list further up is over.
    (told ? NOTHING_REMEMBERED : null)
  return list === told ? null : list
}

/**
 * The same model, told only about the tools on the table. The run keeps all
 * of them, so a call to one that was not described still lands; hiding them
 * from the run instead would turn that call into an error.
 */
function onlyDescribing(
  model: LanguageModel,
  open: ReadonlySet<ToolSetId>,
): LanguageModel {
  if (typeof model === 'string') return model
  return wrapLanguageModel({
    model: model,
    middleware: {
      specificationVersion: 'v4',
      transformParams: async ({ params }) => {
        const names = describedTools(
          params.tools?.map((tool) => tool.name) ?? [],
          open,
        )
        return {
          ...params,
          tools: params.tools?.filter((tool) => names.has(tool.name)),
        }
      },
    },
  })
}

/**
 * AI SDK 7 forwards provider-only `custom` parts into the UI stream:
 * Anthropic sends one per step carrying its message id and raw usage.
 * Nothing here renders them, the providers ignore them when the history
 * goes back out, and every one kept would be persisted and synced with
 * its thread. So they stop at the transport, and a stored conversation
 * keeps the shape it had under AI SDK 6.
 */
export function withoutProviderParts(): TransformStream<
  UIMessageChunk,
  UIMessageChunk
> {
  return new TransformStream({
    transform(chunk, controller) {
      if (chunk.type !== 'custom') controller.enqueue(chunk)
    },
  })
}
