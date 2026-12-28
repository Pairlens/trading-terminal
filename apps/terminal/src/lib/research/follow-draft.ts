// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The report while it is being written: the headline and the answer word by
 * word, and every block as soon as it is whole.
 *
 * A block goes through the same checks as in the finished report
 * (build-report.ts), so nothing shows up here that is taken out later. What
 * the writer is on right now is told by its kind and its title.
 */
import { buildBlock, membersOf, priceNow } from './build-report'
import { readSoFar } from './draft'
import { namedThings } from './names'
import type { ResearchAsk } from './ask'
import type { BlockReads } from './block-reads'
import type { DraftBlock, DraftSoFar, Unfinished } from './draft'
import type { Evidence } from './evidence'
import type { NamedThing, ReportBlock, ResearchReport } from './report'
import type { Library } from './web'

export type LiveDraft = {
  report: ResearchReport
  /** What it is on. Null between two blocks, and when all are there. */
  writing: Unfinished | null
  /** All of it is there, and it reads it against its pages once more. */
  checking?: boolean
}

/** Often enough to be read along with. */
const EVERY_MS = 180

export type DraftFollower = {
  /** All the text there is by now. */
  see: (text: string) => void
  /** That was all of it: the blocks that are still being drawn may land. */
  settle: () => Promise<void>
  checking: () => void
  /** It has to be written again. */
  forget: () => void
  end: () => void
}

export function followDraft({
  ask,
  evidence,
  library,
  reads,
  tell,
}: {
  ask: ResearchAsk
  evidence: Evidence
  library: Library
  reads: BlockReads
  tell: (draft: LiveDraft | null) => void
}): DraftFollower {
  // The same lists every time, so that a block that is there is not drawn
  // again for each word behind it.
  const sources = library.sources()
  const price = priceNow(ask, evidence.charts)
  let members = membersOf({ ask, evidence, library, around: [], now: 0 })
  let named: Array<NamedThing> = []

  let text = ''
  let timer: ReturnType<typeof setTimeout> | null = null
  let over = false
  let said: Pick<DraftSoFar, 'headline' | 'summary' | 'writing'> | null = null
  /** The blocks that are whole, the ones that were drawn, and what came of it. */
  let whole: Array<DraftBlock> = []
  let drawn = 0
  let blocks: Array<ReportBlock> = []
  let drawing = Promise.resolve()
  /** Goes up when all of it is thrown away. */
  let version = 0

  const say = (checking = false) => {
    if (over || !said?.headline) return
    const next = whole.at(drawn)
    tell({
      report: {
        headline: said.headline,
        summary: said.summary,
        named,
        blocks,
        checks: [],
        dates: [],
        missing: [],
        next: [],
        price,
        sources,
        members,
      },
      writing: next
        ? {
            kind: next.kind,
            title: 'title' in next ? next.title : '',
            lines: [],
          }
        : said.writing,
      ...(checking ? { checking } : {}),
    })
  }

  const draw = async (of: number) => {
    const at = drawn
    const { around, evidence: known } = await reads(whole.slice(0, at + 1))
    if (over || of !== version) return
    const context = { ask, library, around, evidence: known, now: Date.now() }
    const block = buildBlock(whole[at], context)
    const named = membersOf(context)
    if (named.length !== members.length) members = named
    if (block) blocks = [...blocks, block]
    drawn = at + 1
    say()
  }

  const look = async () => {
    timer = null
    const of = version
    const draft = await readSoFar(text)
    if (!draft || over || of !== version) return
    said = draft
    if (draft.named.length > named.length) named = namedThings(draft.named)
    // One after the other: they stand in the order they were written in.
    for (let i = whole.length; i < draft.blocks.length; i++)
      drawing = drawing
        .then(() => draw(of))
        .catch((error: unknown) =>
          console.warn('[research] a block could not be drawn yet:', error),
        )
    if (draft.blocks.length > whole.length) whole = draft.blocks
    say()
  }

  const stop = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }

  return {
    see: (now) => {
      text = now
      timer ??= setTimeout(() => void look(), EVERY_MS)
    },
    settle: async () => {
      stop()
      await look()
      await drawing
    },
    checking: () => {
      if (said) said = { ...said, writing: null }
      say(true)
    },
    forget: () => {
      stop()
      version++
      text = ''
      said = null
      whole = []
      drawn = 0
      blocks = []
      named = []
      tell(null)
    },
    end: () => {
      stop()
      over = true
    },
  }
}
