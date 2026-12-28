// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report: the answer first, then how long it holds, then the blocks it is
 * made of. What is out of date says so above everything else.
 *
 * It is this screen from the moment it was asked for. While it is at work the
 * desk is where the blocks will be, and each block lands in the place it has
 * when it is done, so nobody loses their line when it is.
 */
import { ArrowRight, MessageCircleQuestion } from 'lucide-react'
import { Fragment, memo, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Unfinished } from '@/lib/research/draft'
import type { ResearchLive } from '@/lib/research/live'
import type { ReportBlock, ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { hasBlocks } from '@/lib/research/live'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { ResearchMarkdown } from '@/components/research/research-markdown'
import { RESEARCH_AI, setOnScreen, settleFollowUps } from '@/lib/research/desk'
import { useResearchStore } from '@/stores/research-store'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { useFollowsEnd } from '@/components/research-page/follow-end'
import { AskBar, FollowUps } from '@/components/research-page/follow-ups'
import { GoodCard } from '@/components/research-page/good-card'
import { Hero } from '@/components/research-page/hero'
import { keepsPlace } from '@/components/research-page/keep-place'
import { Column } from '@/components/research-page/kit'
import {
  ActAsides,
  BasisAsides,
} from '@/components/research-page/report-asides'
import { Say } from '@/components/research-page/names/say'
import { WithNames } from '@/components/research-page/names/with-names'
import { WithNumbers } from '@/components/research-page/numbers'
import {
  Block,
  blockName,
  rowsOf,
} from '@/components/research-page/report-block'
import { useLive } from '@/components/research-page/report-row'
import { useResearchShell } from '@/components/research-page/shell'
import { useStart } from '@/components/research-page/use-start'
import { useFollowsWriting } from '@/components/research-page/work/follow-writing'
import { Ghost } from '@/components/research-page/work/ghost'
import { WorkSides } from '@/components/research-page/work/work-sides'
import { Folding, Workbench } from '@/components/research-page/work/workbench'
import { outReason, outSince } from '@/components/research-page/words'

// ── Above it ─────────────────────────────────────────────────────────

/** It is out of date: since when, why, and the way to a new one. */
function OutBand({ entry }: { entry: ResearchEntry }) {
  const { t, i18n } = useTranslation()
  const { sheet, open } = useResearchShell()
  const { again } = useStart(open)
  const switcher = useAiSwitcher()
  const choice = useAiChoice(RESEARCH_AI)
  const { id, out, next } = entry
  if (!out && !next) return null
  return (
    <section className="rs-band">
      <div className="min-w-0">
        <h2>
          {next
            ? t('researchPage.out.newer')
            : outSince(t, out?.at ?? 0, i18n.language)}
        </h2>
        {out ? <p>{outReason(t, entry)}</p> : null}
      </div>
      {next ? (
        <button
          type="button"
          className="rs-button"
          data-solid=""
          onClick={() => open(next)}
        >
          {t('researchPage.out.readNewer')}
          <ArrowRight size={21} strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <div className="rs-band-act">
          <button
            type="button"
            className="rs-button"
            data-solid=""
            onClick={() => again(id)}
          >
            {t('researchPage.out.look')}
            <ArrowRight size={21} strokeWidth={2.4} aria-hidden />
          </button>
          {choice ? (
            <>
              <AiWord choice={choice} switcher={switcher} />
              <AiPanel choice={choice} switcher={switcher} sheet={sheet} end />
            </>
          ) : null}
        </div>
      )}
    </section>
  )
}

/** What the one before it said, point by point. */
function Compared({ report: { compared } }: { report: ResearchReport }) {
  const { t } = useTranslation()
  if (!compared) return null
  const words = {
    still: 'still',
    gone: 'gone_claim',
    new: 'new_claim',
  } as const
  return (
    <Column title={t('researchPage.report.compared')}>
      <ul className="rs-checked">
        {compared.map(({ state, claim, text }) => (
          <li key={claim} data-state={state}>
            <div className="min-w-0">
              <b>
                <Say size={null}>{claim}</Say>
              </b>
              <p>
                <Say>{text}</Say>
              </p>
            </div>
            <em>{t(`researchPage.report.${words[state]}`)}</em>
          </li>
        ))}
      </ul>
    </Column>
  )
}

/**
 * A block where it stands. It can be asked about, and its figures can be read
 * in its place. It is drawn once, however much is written behind it.
 */
const Askable = memo(function Askable({
  block,
  at,
  entry,
  sources,
  members,
  busy,
  chosen,
  onAsk,
}: {
  block: ReportBlock
  at: number
  entry: ResearchEntry
  sources: ResearchReport['sources']
  members: ResearchReport['members']
  /** It is still being written. */
  busy: boolean
  chosen: boolean
  onAsk: (at: number) => void
}) {
  const { t } = useTranslation()
  const name = blockName(t, block)
  return (
    <WithNumbers
      block={block}
      entry={entry}
      busy={busy}
      chosen={chosen}
      tools={
        <button
          type="button"
          className="rs-tool"
          aria-label={`${t('researchPage.follow.this')}: ${name}`}
          onClick={() => onAsk(at)}
        >
          <MessageCircleQuestion size={16} strokeWidth={2.2} aria-hidden />
          {t('researchPage.follow.this')}
        </button>
      }
    >
      <Block block={block} entry={entry} sources={sources} members={members} />
    </WithNumbers>
  )
})

/** What it is on right now, at the end of what is there. */
function Doing({ live }: { live: ResearchLive }) {
  const { t } = useTranslation()
  if (live.draft?.writing) return null
  return (
    <p className="rs-doing" role="status">
      <i aria-hidden />
      <span>
        {t(
          live.draft?.checking
            ? 'researchPage.work.checking'
            : 'researchPage.work.writing',
        )}
      </span>
    </p>
  )
}

/** The place of a block: one that is there, or the one it is on. */
type Placed =
  | { kind: ReportBlock['kind']; at: number; block: ReportBlock }
  | { kind: ReportBlock['kind']; at: number; writing: Unfinished }

/** From the first search to the finished report, everything in its place. */
export function ReportScreen({
  entry,
  phone,
}: {
  entry: ResearchEntry
  phone: boolean
}) {
  const { t } = useTranslation()
  const { id } = entry
  const working = entry.status === 'working'
  const live = useLive(id)
  const open = useResearchStore((state) => state.open)
  // Read once it is needed, and again when an answer is written into it.
  const stored = useResearchStore(
    (state) => state.reports[id] as ResearchReport | undefined,
  )
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    if (working) return
    setMissing(open(id) === null)
    void settleFollowUps(id)
    setOnScreen(id)
    return () => setOnScreen(null)
  }, [id, open, working])
  /** Its lines broke while they watched, and stay where they broke. */
  const [watched] = useState(working)
  /** The block they are asking about, by its place. */
  const [about, setAbout] = useState<number | null>(null)
  // What was just asked, or answered while they were somewhere else.
  const [arrived, setArrived] = useState(entry.answered?.id ?? null)

  const report = working ? live?.draft?.report : stored
  const writing = working ? live?.draft?.writing : null
  const end = useRef<HTMLDivElement>(null)
  const follows = useFollowsWriting(id)
  useFollowsEnd(end, working && follows, true)
  if (!report && !working)
    return missing ? (
      <p className="rs-foot px-3 py-8">{t('researchPage.report.gone')}</p>
    ) : null

  const { blocks = [], sources = [], members = [], plain } = report ?? {}
  const [first, ...rest] = rowsOf<Placed>([
    ...blocks.map((block, at) => ({ kind: block.kind, at, block })),
    ...(writing ? [{ kind: writing.kind, at: blocks.length, writing }] : []),
  ])
  const draw = (row: Array<Placed>) => (
    <Fragment key={row[0].at}>
      <div className={row.length > 1 ? 'rs-two' : 'rs-block'}>
        {row.map((one) =>
          'block' in one ? (
            <Askable
              key={one.at}
              block={one.block}
              at={one.at}
              entry={entry}
              sources={sources}
              members={members}
              busy={working}
              chosen={about === one.at}
              onAsk={setAbout}
            />
          ) : (
            <Ghost key="writing" of={one.writing} />
          ),
        )}
      </div>
      {report && !working
        ? row.map(({ at }) => (
            <FollowUps
              key={at}
              entry={entry}
              report={report}
              at={at}
              arrived={arrived}
            />
          ))
        : null}
    </Fragment>
  )
  return (
    <WithNames
      about={entry.ask.about}
      finished={!working}
      report={report ?? undefined}
    >
      <OutBand entry={entry} />
      <article
        ref={keepsPlace}
        className="rs-report"
        data-wide=""
        data-live={working || undefined}
        data-watched={watched ? (phone ? 'phone' : '') : undefined}
      >
        <div className="rs-main">
          <Hero entry={entry} report={report} live={live} />
          {live?.startedAt && working ? (
            <Folding open={!hasBlocks(live.draft)}>
              <Workbench live={live} ask={entry.ask} />
            </Folding>
          ) : null}
          {first ? draw(first) : null}
          {report && !working ? <Compared report={report} /> : null}
          {rest.map(draw)}
          {plain ? (
            <section className="rs-col rs-plain">
              <ResearchMarkdown text={plain} sources={sources} />
            </section>
          ) : null}
          {working && hasBlocks(live?.draft) && live ? (
            <div ref={end}>
              <Doing live={live} />
            </div>
          ) : null}
          {report && !working ? (
            <>
              <FollowUps entry={entry} report={report} arrived={arrived} />
              <AskBar
                entry={entry}
                report={report}
                about={about}
                onAbout={setAbout}
                onAsked={setArrived}
              />
              <p className="rs-foot rs-legal">
                {t('researchPage.report.legal')}
              </p>
            </>
          ) : null}
        </div>
        <aside
          key={working ? 'work' : 'done'}
          className="rs-sides"
          data-arrives={(watched && !working) || undefined}
        >
          {report && !working ? (
            <>
              <div className="rs-side">
                <GoodCard entry={entry} />
                <ActAsides entry={entry} report={report} />
              </div>
              <div className="rs-side">
                <BasisAsides entry={entry} report={report} />
              </div>
            </>
          ) : (
            <WorkSides entry={entry} live={live} phone={phone} />
          )}
        </aside>
      </article>
    </WithNames>
  )
}
