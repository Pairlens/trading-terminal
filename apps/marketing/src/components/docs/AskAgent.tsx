// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Answer, Chip, Ground } from '@pairlens/design-system'
import { cx, ground, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { AGENTS, TOPICS, promptFor, thisPage } from './agents'
import type { ReactNode } from 'react'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const TURN = 2600
const COPIED = 2400

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** Hands the docs to the agent the reader already has. The docs home opens with
 * it at full size; every other article starts with the bar it folds into. The
 * top bar of the site comes in as `children`, because both share one colour. */
export default function AskAgent({
  article,
  children,
}: {
  /** The address of an article. Left out, this is the docs home. */
  article?: string
  children: ReactNode
}) {
  const topics = article ? [thisPage(article), ...TOPICS] : TOPICS
  const [chosen, setChosen] = useState(0)
  const [playing, setPlaying] = useAutoplay()
  const [docked, setDocked] = useState(article !== undefined)
  const [copyWord, setCopyWord] = useState('Copy it')
  const sentence = useRef<HTMLParagraphElement>(null)
  const fold = useRef<HTMLSpanElement>(null)
  const visible = useOnScreen(sentence, 0.3)
  const topic = topics[chosen]
  const prompt = promptFor(topic)

  // Goes through the examples until the reader picks one.
  const turning = playing && visible && !docked
  useEffect(() => {
    if (!turning) return
    const turn = setInterval(
      () => setChosen((now) => (now + 1) % TOPICS.length),
      TURN,
    )
    return () => clearInterval(turn)
  }, [turning])

  // The bar folds a little after it has stuck to the top of the window.
  useEffect(() => {
    if (!fold.current) return
    // The margin reaches far below the window, so only what has left over the
    // top counts, also after a jump to the end and back.
    const watcher = new IntersectionObserver(
      ([entry]) => setDocked(!entry.isIntersecting),
      { rootMargin: '0px 0px 100000px 0px' },
    )
    watcher.observe(fold.current)
    return () => watcher.disconnect()
  }, [])

  useEffect(() => {
    if (copyWord === 'Copy it') return
    const back = setTimeout(() => setCopyWord('Copy it'), COPIED)
    return () => clearTimeout(back)
  }, [copyWord])

  const pick = (index: number) => {
    setPlaying(false)
    setChosen(index)
  }

  const copy = async () => {
    track('docs_agent_asked', { agent: 'copy', topic: topic.text })
    try {
      await navigator.clipboard.writeText(prompt)
      setCopyWord('Copied')
    } catch {
      // The browser said no. The sentence is there to copy by hand.
      if (sentence.current) getSelection()?.selectAllChildren(sentence.current)
      setCopyWord(sentence.current ? 'Selected' : 'Not copied')
    }
  }

  return (
    <>
      <Ground on="cyan" as="div">
        {children}
        {!article && (
          <section className="docs-hero" aria-labelledby="ask-your-agent">
            <Answer id="ask-your-agent" question="Do I have to read all this?">
              Ask your agent to <br className="docs-break" />
              read it for you.
            </Answer>
            <div className={cx('docs-prompt', ground('cream'))}>
              <p ref={sentence} aria-live={playing ? 'off' : 'polite'}>
                Read <a href="/llms.txt">pairlens.finance/llms.txt</a>{' '}
                <span className="docs-help">
                  and help me{' '}
                  <span
                    className={cx('docs-topic', topic.hue && hue(topic.hue))}
                  >
                    {topic.text}
                  </span>
                </span>
              </p>
              <div className="docs-prompt-foot">
                <div
                  className="docs-topics"
                  role="group"
                  aria-label="What you need help with"
                >
                  {topics.map(({ text, hue: tint }, index) => (
                    <Chip
                      key={text}
                      filled
                      hue={tint}
                      chosen={index === chosen}
                      onClick={() => pick(index)}
                    >
                      {capital(text)}
                    </Chip>
                  ))}
                </div>
                <button
                  type="button"
                  className="docs-prompt-copy"
                  onClick={copy}
                >
                  {copyWord}
                </button>
                <PauseToggle
                  playing={playing}
                  onChange={setPlaying}
                  thing="the examples"
                  size="small"
                />
              </div>
            </div>
          </section>
        )}
      </Ground>
      {!article && (
        <div className="docs-fold" aria-hidden="true">
          <span ref={fold} />
        </div>
      )}
      <div className={cx('docs-dock', docked && 'docs-dock-on')}>
        <div className={cx('docs-dock-row', ground('cyan'))}>
          <div className="docs-dock-lead" inert={!docked}>
            <span>
              Ask your agent<span className="docs-dock-to"> to</span>
              <span className="docs-dock-help"> help me</span>
            </span>
            <select
              className={cx(topic.hue && hue(topic.hue))}
              aria-label="What you need help with"
              value={chosen}
              onChange={(event) => pick(Number(event.target.value))}
            >
              {topics.map(({ text }, index) => (
                <option key={text} value={index}>
                  {text}
                </option>
              ))}
            </select>
          </div>
          {AGENTS.map(({ id, name, logo, ask }) => (
            <a
              key={id}
              className="docs-agent"
              href={`${ask}${encodeURIComponent(prompt)}`}
              target="_blank"
              rel="noopener"
              aria-label={`Ask ${name}, opens in a new tab`}
              onClick={() => {
                track('docs_agent_asked', { agent: id, topic: topic.text })
                // In case the agent opens with an empty box.
                navigator.clipboard?.writeText(prompt).catch(() => {})
              }}
            >
              <img src={logo} alt="" width={44} height={44} data-agent={id} />
              <span>{name}</span>
            </a>
          ))}
          <button
            type="button"
            className="docs-agent docs-agent-copy"
            onClick={copy}
          >
            <span aria-live="polite">{copyWord}</span>
          </button>
        </div>
      </div>
      {!article && (
        <Ground on="cyan" as="div">
          <p className="docs-dock-note">
            Opens with the question written for you, and copies it too. Works in
            Cursor, Claude Code or any agent that reads the web.
          </p>
        </Ground>
      )}
    </>
  )
}
