// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report on paper: what the document in Word says, around the drawings of
 * the screen. It is laid out beside the page, where nobody sees it, handed to
 * the printer, and gone with the next press.
 */
import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { paperOf } from './document'
import { LOGO_ADDRESS, footStyle, footText, marginsTakeWords } from './foot'
import type { CSSProperties, ReactNode } from 'react'

import type { PaperPart } from './document'

import type { DocCell, Line, Words } from '@/lib/office/docx'
import type { ReportBlock, ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { toast } from '@/lib/messages'
import {
  PaperContext,
  usePaperStore,
} from '@/components/research-page/paper-store'
import { Block } from '@/components/research-page/report-block'
import { useVenue } from '@/components/research-page/use-venue'

// ── Its words ────────────────────────────────────────────────────────

const inkOf = (color: string | undefined): CSSProperties | undefined =>
  color ? { color: `#${color}` } : undefined

function Piece({
  words: { text, bold, italic, color, link, to, raised },
}: {
  words: Words
}) {
  const style = {
    ...inkOf(color),
    ...(bold ? { fontWeight: 600 } : {}),
    ...(italic ? { fontStyle: 'italic' } : {}),
  }
  const said = raised ? <sup>{text.trim()}</sup> : text
  if (link)
    return (
      <a href={link} style={style}>
        {said}
      </a>
    )
  if (to)
    return (
      <a href={`#rs-${to}`} style={style}>
        {said}
      </a>
    )
  return <span style={style}>{said}</span>
}

const lineOf = (line: Line): ReactNode =>
  typeof line === 'string'
    ? line
    : line.map((words, i) => <Piece key={i} words={words} />)

const Cell = ({ of: { text, fill, align } }: { of: DocCell }) => (
  <td
    style={{
      textAlign: align,
      background: fill ? `#${fill}` : undefined,
    }}
  >
    {lineOf(text)}
  </td>
)

/** These may go on over the page. The rest is moved to the next one whole. */
const LONG: ReadonlySet<ReportBlock['kind']> = new Set([
  'after',
  'cases',
  'claims',
  'falls',
  'finds',
  'quotes',
  'rank',
  'story',
  'table',
  'text',
  'timeline',
])

function Part({
  part,
  entry,
  report,
}: {
  part: PaperPart
  entry: ResearchEntry
  report: ResearchReport
}): ReactNode {
  switch (part.is) {
    case 'block':
      return (
        <div
          className="rs-paper-block"
          data-long={LONG.has(part.block.kind) || undefined}
        >
          <Block
            block={part.block}
            entry={entry}
            sources={report.sources}
            members={report.members}
          />
        </div>
      )
    case 'over':
      return <span className="rs-bubble">{lineOf(part.text)}</span>
    case 'title':
      return <h1>{lineOf(part.text)}</h1>
    case 'heading':
      return <h2>{lineOf(part.text)}</h2>
    case 'subheading':
      return <h3>{lineOf(part.text)}</h3>
    case 'quote':
      return <blockquote>{lineOf(part.text)}</blockquote>
    case 'source':
      return (
        <p data-is="source" id={`rs-${part.mark}`}>
          {lineOf(part.text)}
        </p>
      )
    case 'box':
      return (
        <div data-is="box">
          {part.lines.map((line, i) => (
            <p key={i}>{lineOf(line)}</p>
          ))}
        </div>
      )
    case 'table':
      return (
        <table data-dense={part.dense || undefined}>
          {part.widths ? (
            <colgroup>
              {part.widths.map((width, i) => (
                <col key={i} style={{ width: `${width}em` }} />
              ))}
            </colgroup>
          ) : null}
          {part.head ? (
            <thead>
              <tr>
                {part.head.map((name, i) => (
                  <th key={i}>{name}</th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {part.rows.map((row, y) => (
              <tr key={y}>
                {row.map((cell, x) => (
                  <Cell key={x} of={cell} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )
    // Its block is on the paper itself.
    case 'chart':
      return null
    default:
      return <p data-is={part.is}>{lineOf(part.text)}</p>
  }
}

// ── The printer ──────────────────────────────────────────────────────

/** The logos of what it is about. One that never comes is left out. */
const MOST_WAIT = 1500

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

const frame = () => new Promise((done) => requestAnimationFrame(done))

async function settled(sheet: HTMLElement): Promise<void> {
  // The drawings measure their room first, and are drawn after that.
  await frame()
  await frame()
  const images = [...sheet.querySelectorAll('img')].map((image) => {
    image.loading = 'eager'
    return image.decode().catch(() => {})
  })
  await Promise.race([
    Promise.all([document.fonts.ready, ...images]),
    wait(MOST_WAIT),
  ])
}

export default function Paper({
  entry,
  report,
  name,
}: {
  entry: ResearchEntry
  report: ResearchReport
  /** What the print window calls the file. */
  name: string
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const venue = useVenue(entry.ask)
  const clear = usePaperStore((state) => state.clear)
  const { parts, numberOf } = useMemo(
    () => paperOf({ entry, report, t, language, venue, at: new Date() }),
    [entry, report, t, language, venue],
  )

  const foot = footText(entry, report, language)
  const plain = !marginsTakeWords()

  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.title
    let gone = false
    // Not after `afterprint`: a phone says that while it still draws the
    // pages. Nobody can press anything here until the window is closed.
    const leave = () => clear()
    void (async () => {
      if (sheet.current) await settled(sheet.current)
      if (gone) return
      document.title = name
      window.addEventListener('pointerdown', leave)
      window.addEventListener('keydown', leave)
      try {
        // In the desktop app this is a call to the system, and it can refuse.
        await (window.print() as unknown)
      } catch (error) {
        console.warn('[research] a report could not be printed:', error)
        toast.error(t('researchPage.save.failed'))
        leave()
      }
    })()
    return () => {
      gone = true
      window.removeEventListener('pointerdown', leave)
      window.removeEventListener('keydown', leave)
      if (document.title === name) document.title = before
    }
  }, [name, clear, t])

  return createPortal(
    <div
      ref={sheet}
      className="rs light rs-paper"
      data-plain={plain || undefined}
      aria-hidden
      inert
    >
      <PaperContext.Provider value={numberOf}>
        {parts.map((part, i) => (
          <Part key={i} part={part} entry={entry} report={report} />
        ))}
      </PaperContext.Provider>
      {plain ? (
        <footer>
          <img src={LOGO_ADDRESS} alt="Pairlens" />
          {foot}
        </footer>
      ) : (
        <style>{footStyle(foot)}</style>
      )}
    </div>,
    document.body,
  )
}
