// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Research, asked for in a conversation.
 *
 * There is one place that writes reports (lib/research/desk.ts), and the chat
 * hands over to it: the same questions, the same list, the same reports. A
 * report that still holds is answered from, and never written a second time.
 * The tool comes back at once, since a report takes minutes and lives longer
 * than the conversation it was asked in.
 */
import { tool } from 'ai'
import { z } from 'zod'

import type { AssistantDeps } from './tool-deps'
import type { ResearchEntry } from '@/stores/research-store'
import type {
  AskInstrument,
  AskQuestion,
  ResearchAsk,
} from '@/lib/research/ask'
import { track } from '@/lib/analytics-events'
import i18n from '@/lib/i18n'
import { RECIPES, questionsFor } from '@/lib/research/ask'
import { depthOf } from '@/lib/research/depth'
import { startResearch } from '@/lib/research/desk'
import { knownName } from '@/lib/research/evidence'
import { reportText } from '@/lib/research/report-text'
import { RESEARCH_CLASSES, findSubject } from '@/lib/research/subject'
import {
  existingFor,
  holds,
  researchEntry,
  useResearchStore,
} from '@/stores/research-store'

const instrument = {
  market: z
    .string()
    .optional()
    .describe(
      'Venue id, e.g. okx, alpaca, jupiter, polymarket. For an NFT collection, its chain.',
    ),
  pair: z
    .string()
    .optional()
    .describe(
      'Spelled the way open_instrument takes it: BTC-USDT, AAPL, a token address with its quote, an event id.',
    ),
  assetClass: z
    .enum(RESEARCH_CLASSES as unknown as [string, ...Array<string>])
    .optional(),
}

const QUESTIONS = Object.keys(RECIPES) as [AskQuestion, ...Array<AskQuestion>]

/** What a report says, for whoever has to answer from it. */
function told(entry: ResearchEntry) {
  const report = useResearchStore.getState().open(entry.id)
  return {
    id: entry.id,
    writtenOn: new Date(entry.finishedAt ?? entry.askedAt)
      .toISOString()
      .slice(0, 10),
    ...(entry.good
      ? { goodUntil: new Date(entry.good.day).toISOString().slice(0, 10) }
      : {}),
    ...(entry.out
      ? {
          outOfDate: `Since ${new Date(entry.out.at).toISOString().slice(0, 10)}. Say so before you lean on it.`,
        }
      : {}),
    text: report ? reportText(report) : (entry.summary ?? ''),
  }
}

function nameOf(entry: ResearchEntry): string {
  const { about } = entry.ask
  return about.kind === 'topic' ? about.words : about.name
}

export function buildResearchTools(deps: AssistantDeps) {
  const named = (input: {
    market?: string
    pair?: string
    assetClass?: string
    name?: string
  }): AskInstrument | null => {
    const ref = findSubject(deps, input)
    return ref && { ref, name: input.name || knownName(ref) || ref.id }
  }

  return {
    deep_research: tool({
      description:
        'Hand a question to the Research page, which reads the terminal and the web for some minutes and writes a report with charts, figures and sources. It uses a good part of what the user may spend on their AI, so call it only when they ask for research, a report or a deep look, never on your own account and never for what a search or a market read answers. It comes back at once: with the report they already have when that one still holds, or with one that has just been started. About one instrument, several, or a topic.',
      inputSchema: z.object({
        ...instrument,
        name: z
          .string()
          .max(80)
          .optional()
          .describe('What people call it, when the pair does not say.'),
        several: z
          .array(
            z.object({ ...instrument, name: z.string().max(80).optional() }),
          )
          .min(2)
          .max(20)
          .optional()
          .describe(
            'For a group or a sector, in place of market and pair. Name the group in name.',
          ),
        topic: z
          .string()
          .max(300)
          .optional()
          .describe(
            'For something that is no instrument, in place of market and pair: a theme, or a whole question.',
          ),
        question: z
          .enum(QUESTIONS)
          .describe(
            'About a company: understand, worth (is it expensive), expect (before its numbers), around (who pays it and whom it pays). About a fund: inside (what it holds). About a coin: uses (what it is for), supply (what is still to come), earns (only for a project that charges fees), backing or peg (a stablecoin), holders (who holds a token, can it be sold). With a price: why (it moved), chart (a technical read), flows (who buys and sells), history (has it been here before), ahead (dates that can move it), risks, crowd (borrowed bets, for a perpetual), compare, talk (what people say). An NFT collection: story, traits, owners. An event: odds, settles, changes. A group: recovered, traded, common, reports (companies only). A topic: explain, companies, coins, nfts. own for anything else.',
          ),
        words: z
          .string()
          .max(400)
          .optional()
          .describe(
            'What they want to know in their own words. Always with own. With another question only when they asked for more than it says.',
          ),
        anew: z
          .boolean()
          .optional()
          .describe(
            'Only after they were told that they have a report which still holds, and want a new one all the same.',
          ),
        language: z
          .string()
          .max(20)
          .optional()
          .describe('The language they write in, as a tag, e.g. es.'),
      }),
      execute: ({
        several,
        topic,
        question,
        words,
        anew,
        language,
        ...one
      }) => {
        const members = several?.flatMap((input) => named(input) ?? [])
        const alone = members || topic ? null : named(one)
        const about: ResearchAsk['about'] | null = members
          ? members.length > 1
            ? {
                kind: 'group',
                name: one.name || members.map(({ name }) => name).join(', '),
                members,
              }
            : null
          : topic
            ? { kind: 'topic', words: topic }
            : alone && { kind: 'one', ...alone }
        if (!about)
          return {
            error:
              'Nothing named and nothing on screen. Ask what it is about, or find it with search_instruments.',
          }
        // One of another kind of thing is a question in their own words.
        const fits = questionsFor(about).includes(question)
        if (!fits && !words && question !== 'own')
          return {
            error: `Pick one of ${questionsFor(about).join(', ')} for this, or own with their words.`,
          }
        const ask: ResearchAsk = {
          about,
          question: fits ? question : 'own',
          ...(words ? { words } : {}),
          where: 'everywhere',
        }

        const there = existingFor(ask)
        if (there?.status === 'working')
          return {
            state: 'working' as const,
            id: there.id,
            note: 'This is being written already. The user sees how far it is on a card above your answer. Say so in one sentence.',
          }
        if (there && !anew) {
          track('research_existing_shown', { choice: 'read', from: 'chat' })
          return {
            state: 'there' as const,
            ...told(there),
            note: 'They have this report and it still holds, so nothing was started. It is on a card above your answer. Answer from it in a few sentences and say which day it is from. They can have a new one written if they want.',
          }
        }
        if (there)
          track('research_existing_shown', { choice: 'new', from: 'chat' })
        const entry = startResearch(ask, {
          origin: 'chat',
          ai: deps.ai,
          language: language || i18n.language,
          withoutNotes: deps.fromNothing,
        })
        return entry.status === 'working'
          ? {
              state: 'working' as const,
              id: entry.id,
              minutes: depthOf(deps.ai?.effort, ask).minutes,
              note: 'It has started and goes on by itself, whatever they do in the meantime. A card above your answer shows how far it is and opens it. Say in a sentence or two what it is finding out and that it takes some minutes. Do not wait for it, and do not answer the question yourself.',
            }
          : { error: 'No AI is connected to write it.' }
      },
    }),

    read_research: tool({
      description:
        'The reports the user has on the Research page. Without an id: the list, with what each one answered and whether it still holds. With an id: the whole report, to answer questions about it.',
      inputSchema: z.object({ id: z.string().max(60).optional() }),
      execute: ({ id }) => {
        if (!id)
          return {
            reports: useResearchStore
              .getState()
              .items.slice(0, 30)
              .map((entry) => ({
                id: entry.id,
                about: nameOf(entry),
                question: entry.ask.words ?? entry.ask.question,
                askedOn: new Date(entry.askedAt).toISOString().slice(0, 10),
                state:
                  entry.status !== 'done'
                    ? entry.status
                    : holds(entry)
                      ? 'holds'
                      : 'out of date',
                answer: entry.headline,
              })),
          }
        const entry = researchEntry(id)
        if (!entry) return { error: 'There is no report with that id.' }
        return entry.status === 'done'
          ? told(entry)
          : { error: `It is not finished: ${entry.status}.` }
      },
    }),
  }
}
