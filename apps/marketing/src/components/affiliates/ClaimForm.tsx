// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The claim writes itself into a message while the form is filled in, and the
// visitor sends that message. Nothing typed here leaves the page on its own.
import {
  Button,
  CheckIcon,
  ChipGroup,
  LogoTile,
  Step,
} from '@pairlens/design-system'
import { cx, type as text } from '@pairlens/design-system/classes'
import {
  AFFILIATE_VENUE_MAP,
  buildAffiliateVenueUrl,
} from '@pairlens/shared/affiliates'
import { useId, useState } from 'react'
import { CLAIMABLE, TIERS, claimMessage, nextStep } from './content'
import type { AffiliateTier, ReferralField } from '@pairlens/shared/affiliates'
import type { Claim } from './content'
import { SITE } from '@/lib/site'
import { track } from '@/scripts/analytics-events'

const EMPTY: Claim = { tier: TIERS[0], code: '', venues: [], params: {} }

export default function ClaimForm() {
  const [claim, setClaim] = useState(EMPTY)
  const [copied, setCopied] = useState(false)
  const { tier, venues, params } = claim
  const missing = nextStep(claim)
  const message = claimMessage(claim)

  const change = (part: Partial<Claim>) => {
    setCopied(false)
    setClaim((was) => ({ ...was, ...part }))
  }

  const pickTier = (id: AffiliateTier) => {
    const next = TIERS.find((each) => each.id === id)!
    track('affiliate_tier_picked', { tier: id })
    change({ tier: next, venues: venues.slice(0, next.venues) })
  }

  const toggle = (id: string) => {
    const had = venues.includes(id)
    if (!had && venues.length >= tier.venues) return
    track('affiliate_venue_toggled', {
      venue: id,
      action: had ? 'removed' : 'added',
    })
    change({
      venues: had ? venues.filter((each) => each !== id) : [...venues, id],
    })
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
    } catch {
      // Without the clipboard the message is still there to be selected.
      return
    }
    setCopied(true)
    track('affiliate_claim_copied', {
      tier: tier.id,
      venue_count: venues.length,
    })
  }

  return (
    <div className="aff-claim">
      <div>
        <section>
          <Step number={1} hue="orange" as="h3">
            Pick your tier
          </Step>
          <ChipGroup
            filled
            label="Your tier"
            options={TIERS.map(({ id, name, venues: count }) => ({
              value: id,
              label: `${name}, ${count} venues`,
            }))}
            value={tier.id}
            onValueChange={pickTier}
          />
          {tier.id !== 'bronze' && (
            <div className="aff-code">
              <Field
                label={`Your ${tier.name} code`}
                value={claim.code}
                onChange={(code) => change({ code })}
              />
              <p>
                No code yet?{' '}
                <a className={text.link} href={SITE.x}>
                  Ask @pairlens on X
                </a>
              </p>
            </div>
          )}
        </section>

        <section>
          <Step number={2} hue="iris" as="h3">
            Pick your venues
          </Step>
          <p>
            {venues.length} of {tier.venues} picked.
          </p>
          <div className="aff-venues" role="group" aria-label="Venues">
            {CLAIMABLE.map(({ id, label }) => {
              const picked = venues.includes(id)
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={picked}
                  disabled={!picked && venues.length >= tier.venues}
                  onClick={() => toggle(id)}
                >
                  <LogoTile src={`/logos/${id}.webp`} alt="" size={38} />
                  {label}
                  {picked && <CheckIcon size={14} />}
                </button>
              )
            })}
          </div>
        </section>

        <section>
          <Step number={3} hue="green" as="h3">
            Paste your codes
          </Step>
          {venues.length === 0 && (
            <p>Pick a venue and its field appears here.</p>
          )}
          {venues.map((id) => {
            const { label, referral } = AFFILIATE_VENUE_MAP[id]
            const values = params[id] ?? {}
            const link = buildAffiliateVenueUrl(id, values)
            return (
              <div key={id} className="aff-venue">
                <h4>{label}</h4>
                <div>
                  {referral?.fields.map((field) => (
                    <Field
                      key={field.key}
                      label={field.label}
                      field={field}
                      value={values[field.key] ?? ''}
                      onChange={(value) =>
                        change({
                          params: {
                            ...params,
                            [id]: { ...values, [field.key]: value },
                          },
                        })
                      }
                    />
                  ))}
                </div>
                {link && (
                  <p>
                    It leads to{' '}
                    <a className={text.link} href={link} rel="nofollow">
                      {link.replace('https://', '')}
                    </a>
                  </p>
                )}
              </div>
            )
          })}
        </section>
      </div>

      <section className="aff-send" aria-labelledby="send-it">
        <Step number={4} hue="gold" as="h3" id="send-it">
          Send it
        </Step>
        <p className={cx('pds-field pds-iris', 'aff-message')}>{message}</p>
        <div className="pds-row">
          <Button disabled={missing !== undefined} onClick={copy}>
            {copied ? 'Copied' : 'Copy the message'}
          </Button>
          <Button variant="second" href={SITE.x}>
            Open @pairlens on X
          </Button>
        </div>
        <p aria-live="polite">
          {missing ??
            (copied
              ? 'Now paste it in a direct message to @pairlens on X.'
              : 'All there. Copy it and send it to @pairlens on X.')}
        </p>
      </section>
    </div>
  )
}

function Field({
  label,
  field,
  value,
  onChange,
}: {
  label: string
  /** What the venue's own codes look like. */
  field?: ReferralField
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  // Nobody is told off in the middle of typing.
  const [left, setLeft] = useState(false)
  const wrong = left && !!value && field && !field.pattern.test(value)

  return (
    <div className="aff-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        placeholder={field && `Like ${field.example}`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={wrong}
        aria-describedby={wrong ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value.trim())}
        onBlur={() => setLeft(true)}
      />
      {wrong && (
        <p id={`${id}-hint`}>
          That does not look right. Expected {field.hint}.
        </p>
      )}
    </div>
  )
}
