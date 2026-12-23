// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The last step: an email, the six digits it gets, and the link is live. The
// same email brings a link back later to change it. Two ways lead to X instead:
// asking for a Silver or Gold code, and a day when the page cannot make links.
import { Button, Step } from '@pairlens/design-system'
import { cx, type as text } from '@pairlens/design-system/classes'
import {
  AFFILIATE_CODE_PATTERN,
  AFFILIATE_VENUE_MAP,
} from '@pairlens/shared/affiliates'
import { useRef, useState } from 'react'
import { Field } from './Field'
import {
  askMessage,
  claimMessage,
  explain,
  isChanged,
  linkName,
  linksOf,
  needsInvite,
  nextStep,
  shareLink,
} from './content'
import type { ReactNode } from 'react'
import type { Claim } from './content'
import type { AffiliateProfile } from '@/lib/affiliate-api'
import {
  Refusal,
  emailCode,
  isSelfService,
  makeLink,
  readProfile,
  saveLink,
  signIn,
} from '@/lib/affiliate-api'
import { humanCheck } from '@/lib/human-check'
import { SITE } from '@/lib/site'
import { track } from '@/scripts/analytics-events'

const NAME = {
  pattern: AFFILIATE_CODE_PATTERN,
  hint: '3 to 32 letters, digits or hyphens',
}
/** Good enough to catch a typo. The email itself is the real test. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DIGITS = 6
const WHY_EMAIL = `We send you ${DIGITS} digits, to know it is you when you come back to change it. That makes a free Pairlens account.`

interface GetLinkProps {
  claim: Claim
  profile: AffiliateProfile | undefined
  /** `show` puts it in the form, in place of what is there. */
  onProfile: (profile: AffiliateProfile, show: boolean) => void
}

type View = 'form' | 'digits' | 'done' | 'by hand'

export function GetLink({ claim, profile, onProfile }: GetLinkProps) {
  const [view, setView] = useState<View>('form')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [digits, setDigits] = useState('')
  const [token, setToken] = useState<string>()
  /** Somebody who came back for a link they have. */
  const [returning, setReturning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string>()
  const checkHere = useRef<HTMLDivElement>(null)

  const linkCalled = profile?.code ?? name
  const invite =
    needsInvite(claim, profile?.tier) && claim.invite ? claim.invite : undefined
  const locked = needsInvite(claim, profile?.tier) && !invite

  /** Runs one step, and says what went wrong with it. */
  const attempt = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setSaid(undefined)
    try {
      await work()
    } catch (error) {
      const { text: words, byHand } = explain(error)
      const code = error instanceof Refusal ? error.code : 'UNKNOWN'
      track('affiliate_claim_refused', { reason: code })
      if (code === 'HTTP_401') setToken(undefined)
      setSaid(words)
      if (byHand) setView('by hand')
    } finally {
      setBusy(false)
    }
  }

  const sendDigits = () =>
    attempt(async () => {
      if (!(await isSelfService())) {
        setView('by hand')
        return
      }
      await emailCode(email, await humanCheck(checkHere.current!))
      track('affiliate_code_sent', { returning })
      setDigits('')
      setView('digits')
    })

  const save = async (session: string, has: AffiliateProfile | undefined) => {
    const links = linksOf(claim)
    const saved = has
      ? await saveLink(session, { invite, links })
      : await makeLink(session, { code: name, invite, links })
    track('affiliate_link_saved', {
      tier: saved.tier,
      venue_count: saved.links.length,
      how: has ? 'changed' : 'new',
    })
    onProfile(saved, true)
    setView('done')
  }

  const enterDigits = (otp: string) =>
    attempt(async () => {
      const session = token ?? (await signIn(email, otp))
      setToken(session)
      const has = (await readProfile(session)) ?? undefined
      setView('form')
      setReturning(false)
      if (has) {
        onProfile(has, returning)
        setSaid(
          returning
            ? undefined
            : `You already have a link, ?ref=${has.code}. Save these venues to it?`,
        )
      } else if (returning) {
        setSaid('That email has no link yet. Fill in the form to make one.')
      } else {
        await save(session, undefined)
      }
    })

  if (view === 'done' && profile && !isChanged(claim, profile)) {
    return (
      <Panel
        key="done"
        title={profile.status === 'pending' ? 'Almost there' : 'It is live'}
      >
        <p className={BUBBLE}>
          {shareLink(profile.code).replace('https://', '')}
        </p>
        <div className="pds-row">
          <CopyButton
            label="Copy your link"
            value={shareLink(profile.code)}
            onCopied={() => track('affiliate_link_copied')}
          />
        </div>
        <p>
          {profile.status === 'pending'
            ? 'We look at every new name first. Your link starts to work when we have seen it.'
            : whoGoesWhere(profile)}{' '}
          To change it, edit the form and save. Another day, come back with the
          same email.
        </p>
      </Panel>
    )
  }

  if (view === 'by hand') {
    return (
      <Panel key="by hand" title="Send it to us">
        <p className="aff-before">
          {said ?? 'This page cannot make links right now.'} Send us this on X
          instead, and we make your link by hand.
        </p>
        <ToX
          claim={claim}
          message={claimMessage(claim, linkCalled)}
          ready={!nextStep(claim)}
        />
        <Button
          variant="second"
          onClick={() => {
            setSaid(undefined)
            setView('form')
          }}
        >
          Try again
        </Button>
      </Panel>
    )
  }

  if (view === 'digits') {
    return (
      <Panel
        key="digits"
        title="Check your email"
        onSubmit={() => digits.length === DIGITS && enterDigits(digits)}
      >
        <p className="aff-before">
          We sent {DIGITS} digits to {email}.
        </p>
        <Field
          label="The digits"
          value={digits}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={DIGITS}
          autoFocus
          onChange={(value) => {
            const next = value.replace(/\D/g, '')
            setDigits(next)
            if (next.length === DIGITS) enterDigits(next)
          }}
        />
        <div className="pds-row">
          <Button type="submit" disabled={busy || digits.length < DIGITS}>
            {busy ? 'One moment' : returning ? 'Get my link' : 'Make it live'}
          </Button>
          <Button
            variant="second"
            disabled={busy}
            onClick={() => {
              setSaid(undefined)
              setView('form')
            }}
          >
            Send it again
          </Button>
        </div>
        <p aria-live="polite">{said}</p>
      </Panel>
    )
  }

  if (locked && !returning) {
    return (
      <Panel key="ask" title={`Ask for your ${claim.tier.name} code`}>
        <p className="aff-before">
          Have one already? Paste it under your tier. If not, send us this:
        </p>
        <ToX claim={claim} message={askMessage(claim.tier)} ready />
      </Panel>
    )
  }

  const missing =
    (!returning && nextStep(claim)) ||
    (!returning && !AFFILIATE_CODE_PATTERN.test(linkCalled)
      ? 'Next, name your link.'
      : !token && !EMAIL.test(email)
        ? 'Next, enter your email.'
        : undefined)

  return (
    <Panel
      key="form"
      title={profile ? 'Save your changes' : 'Get your link'}
      onSubmit={() => {
        if (missing) return
        if (token) attempt(() => save(token, profile))
        else sendDigits()
      }}
    >
      {profile && <p className={BUBBLE}>?ref={profile.code}</p>}
      {!profile && !returning && (
        <Field
          label="Name your link"
          example="cryptojane"
          expected={NAME}
          maxLength={32}
          value={name}
          onChange={(value) => setName(linkName(value))}
        />
      )}
      {!token && (
        <Field
          label="Your email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={setEmail}
        />
      )}
      <div ref={checkHere} />
      <div className="pds-row">
        <Button type="submit" disabled={busy || !!missing}>
          {busy
            ? 'One moment'
            : !token
              ? 'Email me the digits'
              : profile
                ? 'Save the changes'
                : 'Make it live'}
        </Button>
      </div>
      <p aria-live="polite">
        {said} {missing ?? (!token && WHY_EMAIL)}
      </p>
      {!token && (
        <p className="aff-returning">
          {returning ? 'No link yet? ' : 'Already have a link? '}
          <button
            type="button"
            className={text.link}
            onClick={() => {
              setSaid(undefined)
              setReturning(!returning)
            }}
          >
            {returning ? 'Make one' : 'Change it'}
          </button>
        </p>
      )}
    </Panel>
  )
}

const BUBBLE = cx('pds-field pds-iris', 'aff-message')

function whoGoesWhere({ links }: AffiliateProfile): string {
  const names = links.map(({ venue }) => AFFILIATE_VENUE_MAP[venue].label)
  if (names.length === 0) return 'It has no venues yet, so add one.'
  const list = new Intl.ListFormat('en').format(names)
  return `People who open it sign up to ${list} with your code${names.length > 1 ? 's' : ''}.`
}

function Panel({
  title,
  onSubmit,
  children,
}: {
  title: string
  onSubmit?: () => void
  children: ReactNode
}) {
  return (
    // What is typed here stays out of the analytics, clicks included.
    <form
      className="aff-send ph-no-capture"
      aria-labelledby="get-link"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit?.()
      }}
    >
      <Step number={4} hue="gold" as="h3" id="get-link">
        {title}
      </Step>
      {children}
    </form>
  )
}

/** A message ready to be sent, and the place to send it to. */
function ToX({
  claim,
  message,
  ready,
}: {
  claim: Claim
  message: string
  ready: boolean
}) {
  return (
    <>
      <p className={BUBBLE}>{message}</p>
      <div className="pds-row">
        <CopyButton
          label="Copy the message"
          value={message}
          disabled={!ready}
          onCopied={() =>
            track('affiliate_claim_copied', {
              tier: claim.tier.id,
              venue_count: claim.venues.length,
            })
          }
        />
        <Button variant="second" href={SITE.x}>
          Open @pairlens on X
        </Button>
      </div>
    </>
  )
}

function CopyButton({
  label,
  value,
  disabled,
  onCopied,
}: {
  label: string
  value: string
  disabled?: boolean
  onCopied: () => void
}) {
  // The value it copied, so a changed message can be copied again.
  const [copied, setCopied] = useState<string>()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Without the clipboard it is still there to be selected.
      return
    }
    setCopied(value)
    onCopied()
  }
  return (
    <Button disabled={disabled} onClick={copy}>
      {copied === value ? 'Copied' : label}
    </Button>
  )
}
