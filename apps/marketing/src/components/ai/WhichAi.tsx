// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "Which AI does it use?": the answer runs through the models once, each with
// its own colour over the whole first screen, and settles on "Yours."
import { Bubble, Button, LogoTile } from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { LaptopIcon } from './LaptopIcon'
import type { CSSProperties, ReactNode } from 'react'
import type { Field } from '@pairlens/design-system/classes'
import { Clip } from '@/components/Clip'
import { ASSISTANTS } from '@/lib/assistants'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { SITE } from '@/lib/site'

interface Word {
  text: string
  hue: Field
  /** How wide it is at a size of 1, so it always fills the row. */
  width: number
}

const HUES: ReadonlyArray<Field> = [
  'orange',
  'green',
  'cyan',
  'gold',
  'iris',
  'magenta',
  'gold',
]
const WIDTHS = [6.6, 7.7, 7.1, 5.1, 9.1, 5.1, 10.7]

const WORDS: ReadonlyArray<Word> = [
  ...ASSISTANTS.map(({ name }, i) => ({
    text: `${name}.`,
    hue: HUES[i],
    width: WIDTHS[i],
  })),
  { text: 'Yours.', hue: 'iris', width: 5.6 },
  { text: 'Local.', hue: 'green', width: 5.3 },
]
const YOURS: number = ASSISTANTS.length
const LOCAL = YOURS + 1

const FACTS: ReadonlyArray<{ count: number; of: string; hue: Field }> = [
  { count: 113, of: 'tools it can use', hue: 'gold' },
  { count: 7, of: 'asset classes', hue: 'green' },
  { count: 28, of: 'steps in one answer', hue: 'cyan' },
]

/** `children` is the site's top bar, which sits in the same colour. */
export default function WhichAi({ children }: { children?: ReactNode }) {
  const section = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(section, 0.5)
  const [playing, setPlaying] = useAutoplay()
  const [now, setNow] = useState({
    at: YOURS,
    under: WORDS[YOURS].hue,
    run: 0,
  })
  /** The next model of the one lap, or null once it is over. */
  const [lap, setLap] = useState<number | null>(0)

  const show = (at: number) =>
    setNow((was) =>
      was.at === at ? was : { at, under: WORDS[was.at].hue, run: was.run + 1 },
    )

  useEffect(() => {
    if (lap === null || !playing || !visible) return
    const timer = setTimeout(
      () => {
        show(lap)
        setLap(lap === YOURS ? null : lap + 1)
      },
      lap === 0 ? 1300 : 900,
    )
    return () => clearTimeout(timer)
  }, [lap, playing, visible])

  // A picked one stays a moment, and then the answer is "Yours." again.
  useEffect(() => {
    if (lap !== null || now.at === YOURS) return
    const timer = setTimeout(() => show(YOURS), 2600)
    return () => clearTimeout(timer)
  }, [lap, now.at])

  const pick = (at: number) => {
    setLap(null)
    show(at)
  }

  const word = WORDS[now.at]
  return (
    <div ref={section} className={cx('pds-field ai-top', hue(now.under))}>
      {now.run > 0 && (
        <span
          key={now.run}
          aria-hidden="true"
          className={cx('ai-pour', hue(word.hue))}
        />
      )}
      {children}
      <section className="ai-hero" aria-labelledby="which">
        <h1 id="which" className="pds-heading">
          <Bubble>Which AI does it use?</Bubble>
          <span className="pds-hidden"> Yours.</span>
          <span className="ai-word" aria-hidden="true">
            <span
              key={now.at}
              className={now.run > 0 ? 'ai-word-lands' : undefined}
              style={{ '--width': word.width } as CSSProperties}
            >
              {word.text}
            </span>
          </span>
        </h1>
        <div className="ai-hero-foot">
          <div className="ai-picks" role="group" aria-label="Try one">
            {ASSISTANTS.map(({ name, logo }, at) => (
              <button
                key={name}
                type="button"
                aria-pressed={at === now.at}
                aria-label={name}
                onClick={() => pick(at)}
              >
                <LogoTile src={logo} alt="" size={64} />
              </button>
            ))}
            <button
              type="button"
              aria-pressed={now.at === LOCAL}
              aria-label="A model on your own machine"
              onClick={() => pick(LOCAL)}
            >
              <LaptopIcon size={64} />
            </button>
          </div>
          <div className="ai-hero-text">
            <p>
              Connect the model you already use and it gets the whole terminal.
              It reads your charts, draws your levels, researches with sources,
              writes your Python and drafts the order for you to approve.
            </p>
            <div className="pds-row">
              <Button href={SITE.launchUrl} data-launch-terminal="ai-hero">
                Launch in browser
              </Button>
              <Button href="#connect" variant="second">
                See how to connect it
              </Button>
            </div>
          </div>
        </div>
        <div className="ai-film">
          <div className="ai-film-screen">
            <Clip
              name="trading-wide"
              label="A clip of the terminal: the assistant is asked for six indicators and adds them to an XRP chart one by one"
              playing={playing}
            />
            <Button
              variant="second"
              size="small"
              onClick={() => setPlaying(!playing)}
            >
              {playing ? 'Pause the clip' : 'Play the clip'}
            </Button>
          </div>
          <dl className="ai-facts">
            {FACTS.map((fact) => (
              <div key={fact.of} className={hue(fact.hue)}>
                <dt>{fact.of}</dt>
                <dd>{fact.count}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  )
}
