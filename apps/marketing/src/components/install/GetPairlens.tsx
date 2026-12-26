// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The first two sections of /install: the two doors, with the download already
// set to the visitor's own system, and what to do with the file. On a phone
// there is nothing to install, so the browser takes the big door.
import {
  Answer,
  ArrowOutIcon,
  ArrowUpIcon,
  Button,
  ChipGroup,
  CodeBlock,
  Ground,
  LinuxIcon,
  MacIcon,
  Step,
  WindowsIcon,
} from '@pairlens/design-system'
import { type as text } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { SYSTEMS } from './content'
import type { SystemId } from './content'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { LaunchBars } from '@/components/LaunchButton'
import { SITE } from '@/lib/site'
import { track, visitorOs } from '@/scripts/analytics-events'

const ICONS = { mac: MacIcon, win: WindowsIcon, linux: LinuxIcon }

const isSystem = (os: string): os is SystemId => os in ICONS

/** Long enough to read that the download started before the page moves on. */
const READ_MS = 1100

/** `children` is the site's top bar, which sits in the same colour. */
export default function GetPairlens({ children }: { children?: ReactNode }) {
  const steps = useRef<HTMLDivElement>(null)
  const moveOn = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [chosen, setChosen] = useState<SystemId>('mac')
  const [phone, setPhone] = useState(false)
  /** Where the door was pressed. The colour pours from there. */
  const [started, setStarted] = useState<{ x: number; y: number }>()

  useEffect(() => {
    const os = visitorOs()
    if (isSystem(os)) setChosen(os)
    setPhone(os === 'mobile')
    return () => clearTimeout(moveOn.current)
  }, [])

  const system = SYSTEMS.find(({ id }) => id === chosen)!

  const start = (event: MouseEvent<HTMLAnchorElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    // A press from the keyboard has no place of its own.
    const byHand = event.detail > 0
    setStarted({
      x: byHand ? event.clientX - box.left : box.width / 2,
      y: byHand ? event.clientY - box.top : box.height / 2,
    })
    clearTimeout(moveOn.current)
    moveOn.current = setTimeout(
      () =>
        steps.current?.scrollIntoView({
          behavior: reducedMotion() ? 'auto' : 'smooth',
        }),
      READ_MS,
    )
  }

  return (
    <>
      <Ground on="orange">
        {children}
        <div className="get-hero">
          <Answer as="h1" question="Where can I use Pairlens?" largest>
            {phone ? 'Trade on your phone.' : 'Browser or desktop.'}
          </Answer>
          <p className="get-lead">
            {phone
              ? 'Open the free mobile terminal in your browser. No download or sign-up needed.'
              : 'Open live charts in your browser without signing up. Download the free desktop app for more exchanges and bots that run in the background.'}
          </p>

          {phone ? (
            <div className="pds-launch">
              <a
                className="pds-door pds-door-main"
                href={SITE.launchUrl}
                data-launch-terminal="install-hero"
              >
                <LaunchBars count={12} />
                <span className="pds-door-title">Launch in browser</span>
                <ArrowOutIcon className="pds-door-arrow" />
              </a>
              <SendToComputer />
            </div>
          ) : (
            <>
              <ChipGroup
                className="get-systems"
                label="Your system"
                filled
                options={SYSTEMS.map(({ id, name }) => {
                  const Icon = ICONS[id]
                  return { value: id, label: name, icon: <Icon size={24} /> }
                })}
                value={chosen}
                onValueChange={(id) => {
                  setChosen(id)
                  setStarted(undefined)
                }}
              />
              <div className="pds-launch">
                <a
                  className="pds-door pds-door-main get-door"
                  href={system.href}
                  data-os-download="install-door"
                  data-os={system.os}
                  onClick={start}
                >
                  {started && (
                    <span
                      className="get-pour"
                      aria-hidden="true"
                      style={
                        {
                          '--x': `${started.x}px`,
                          '--y': `${started.y}px`,
                        } as CSSProperties
                      }
                    />
                  )}
                  <span className="pds-door-title">
                    {started
                      ? 'Download started'
                      : `Download for ${system.name}`}
                  </span>
                  <ArrowUpIcon className="pds-door-arrow" />
                </a>
                <a
                  className="pds-door"
                  href={SITE.launchUrl}
                  data-launch-terminal="install-hero"
                >
                  <LaunchBars count={18} />
                  <span className="pds-door-title">Launch in browser</span>
                  <span className="site-launch-note get-door-note">
                    No download or Pairlens account needed.
                  </span>
                </a>
              </div>
              <p className="get-files" aria-live="polite">
                {started ? (
                  <span>
                    Nothing happened?{' '}
                    <a
                      className={text.link}
                      href={system.href}
                      data-os-download="install-again"
                      data-os={system.os}
                      onClick={() =>
                        track('download_retried', { os: system.os })
                      }
                    >
                      Download it again
                    </a>
                  </span>
                ) : (
                  <span>{system.file}</span>
                )}
                <span>
                  {system.otherwise}{' '}
                  {system.others.map(({ label, href }) => (
                    <a
                      key={href}
                      className={text.link}
                      href={href}
                      data-os-download="install-other-file"
                      data-os={system.os}
                    >
                      {label}
                    </a>
                  ))}
                </span>
                <span>
                  Looking for an older one?{' '}
                  <a className={text.link} href={`${SITE.repo}/releases`}>
                    See all releases
                  </a>
                </span>
              </p>
            </>
          )}
        </div>
      </Ground>

      {!phone && (
        <div ref={steps} id="steps">
          <Ground on="page" band aria-labelledby="file">
            <Answer id="file" question="How do I install Pairlens?">
              Install the desktop app.
            </Answer>
            {/* All three are in the page, so a search engine reads them too. */}
            {SYSTEMS.map((each) => (
              <ol
                key={each.id}
                className="get-steps"
                hidden={each.id !== chosen}
                aria-label={`On ${each.name}`}
              >
                {each.steps.map((step, index) => (
                  <li key={step.title}>
                    <Step number={index + 1} as="h3">
                      {step.title}
                    </Step>
                    <div>
                      <p>{step.text}</p>
                      {step.command && <CodeBlock>{step.command}</CodeBlock>}
                    </div>
                  </li>
                ))}
              </ol>
            ))}
          </Ground>
        </div>
      )}
    </>
  )
}

/** What a phone can do about the app: take this page to the computer. */
function SendToComputer() {
  const [copied, setCopied] = useState(false)
  const [canShare, setCanShare] = useState(false)
  useEffect(() => setCanShare('share' in navigator), [])
  const url = `${SITE.url}/install`

  return (
    <div className="pds-door">
      <h2 className="pds-door-title">Install it later</h2>
      <p className="get-send">
        Send yourself this page and open it on your computer.
      </p>
      <div className="pds-row">
        <Button
          onClick={() => {
            track('install_page_shared', { method: 'copy_link' })
            navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }}
        >
          {copied ? 'Copied' : 'Copy the link'}
        </Button>
        {canShare && (
          <Button
            onClick={() => {
              track('install_page_shared', { method: 'native_share' })
              // Closing the share sheet rejects. There is nothing to repair.
              navigator.share({ title: 'Pairlens', url }).catch(() => {})
            }}
          >
            Share it
          </Button>
        )}
      </div>
      <span className="pds-hidden" aria-live="polite">
        {copied ? 'The link is copied.' : ''}
      </span>
    </div>
  )
}
