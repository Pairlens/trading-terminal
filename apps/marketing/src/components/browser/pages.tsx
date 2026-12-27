// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The three pages in the panel, drawn in our own shapes around what was really
// said. Grey lines stand for everything that is not quoted: nothing here is made
// up, and nobody could take it for the real site.
import { cx } from '@pairlens/design-system/classes'
import { memo } from 'react'
import { SiteIcon } from './SiteIcon'
import type { DayId } from './days'
import type { ReactNode } from 'react'

export interface PageProps {
  /** Which moment of the day it is. */
  moment: number
  /** From 0 to 1, in tenths: how much has been said under the post. */
  talk: number
}

/** Text nobody needs to read. */
function Lines({ widths }: { widths: ReadonlyArray<number> }) {
  return widths.map((width, at) => (
    <span
      key={at}
      className="browser-line"
      style={{ width: `${width}%` }}
      aria-hidden="true"
    />
  ))
}

function Post({
  by,
  handle,
  when,
  wrong = false,
  children,
}: {
  by: string
  handle: string
  when: string
  wrong?: boolean
  children: ReactNode
}) {
  return (
    <article className="browser-post browser-post-new">
      <div>
        <p className="browser-post-by">
          <strong>{by}</strong> {handle}
          <span>{when}</span>
        </p>
        <p className={cx('browser-post-text', wrong && 'browser-post-wrong')}>
          {children}
        </p>
        {wrong && (
          <p className="browser-verdict">False. The account was taken over.</p>
        )}
      </div>
    </article>
  )
}

function XPage({ moment }: PageProps) {
  return (
    <div className="browser-page browser-x">
      <p className="browser-page-head">
        <SiteIcon site="x" size={22} />
        bitcoin etf
        <span>Latest</span>
      </p>
      {moment > 1 && (
        <Post by="Gary Gensler" handle="@GaryGensler" when="4:26 PM">
          The @SECGov twitter account was compromised, and an unauthorized tweet
          was posted.
        </Post>
      )}
      {moment > 0 && (
        <Post by="SEC" handle="@SECGov" when="4:11 PM" wrong={moment > 1}>
          … grants approval for #Bitcoin ETFs for listing on all registered
          national securities exchanges.
        </Post>
      )}
      {[
        [92, 70],
        [84, 96, 40],
        [95, 58],
        [88, 74],
      ].map((widths, at) => (
        <div key={at} className="browser-post">
          <div>
            <Lines widths={[34, ...widths]} />
          </div>
        </div>
      ))}
    </div>
  )
}

const COMMENTS = [
  [88, 46],
  [64],
  [94, 82, 30],
  [72],
  [90, 55],
  [48],
  [86, 68],
  [77],
  [93, 38],
]

function RedditPage({ talk }: PageProps) {
  return (
    <div className="browser-page browser-reddit">
      <p className="browser-page-head">
        <SiteIcon site="reddit" size={26} />
        r/SatoshiStreetBets
      </p>
      <article className="browser-thread">
        <h3>Let’s make DOGECOIN a thing. That’s it, that’s the post.</h3>
        <p>One of the early posts, as CNBC quoted it</p>
      </article>
      <div className="browser-comments">
        {COMMENTS.slice(0, Math.ceil(talk * COMMENTS.length)).map(
          (widths, at) => (
            <div key={at} className={cx(at % 3 === 1 && 'browser-reply')}>
              <Lines widths={[26, ...widths]} />
            </div>
          ),
        )}
      </div>
    </div>
  )
}

function YouTubePage({ moment }: PageProps) {
  const live = moment > 0
  return (
    <div className="browser-page browser-youtube">
      <div className="browser-video" data-live={live ? '' : undefined}>
        {/* The mountains behind Jackson Hole, and a stand with a microphone. */}
        <svg
          viewBox="0 0 640 360"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
        >
          <path
            className="browser-far"
            d="M0 250 90 168l44 40 74-96 38 44 62-104 46 78 40-34 70 92 52-46 124 118v100H0z"
          />
          <path
            className="browser-snow"
            d="m308 52-34 57 22-10 14 18 16-20 20 12zM208 112l-26 34 20-6 12 12 18-14zM394 96l-24 21 18 1 10 14 14-8 6 6z"
          />
          <path
            className="browser-near"
            d="M0 292c90-34 170-8 262-22s160-38 378 8v82H0z"
          />
          <path
            className="browser-stand"
            d="M270 262h100l-14 98h-72zM316 262v-40h8v40zM311 200h18v26h-18z"
          />
        </svg>
        <span className="browser-live">{live ? 'Live' : 'Starts soon'}</span>
      </div>
      <h3>Monetary Policy and the Fed’s Framework Review</h3>
      <p className="browser-channel">
        <SiteIcon site="youtube" size={22} />
        Jackson Hole, 22 August 2025
      </p>
      {live && (
        <blockquote>
          “… the shifting balance of risks may warrant adjusting our policy
          stance.”
        </blockquote>
      )}
    </div>
  )
}

const PAGES: Record<DayId, (props: PageProps) => ReactNode> = {
  x: XPage,
  reddit: RedditPage,
  youtube: YouTubePage,
}

/** Drawn again only when something on it changes, and not with every frame. */
export const SitePage = memo(function SitePage({
  site,
  ...rest
}: PageProps & { site: DayId }) {
  const Page = PAGES[site]
  return <Page {...rest} />
})
