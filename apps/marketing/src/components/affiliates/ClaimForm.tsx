// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Pick a tier, pick the venues, paste their codes. What happens with it, from
// the email to the finished link, is GetLink.
import { CheckIcon, ChipGroup, LogoTile, Step } from '@pairlens/design-system'
import { type as text } from '@pairlens/design-system/classes'
import {
  AFFILIATE_VENUE_MAP,
  buildAffiliateVenueUrl,
} from '@pairlens/shared/affiliates'
import { useState } from 'react'
import { Field } from './Field'
import { GetLink } from './GetLink'
import {
  CLAIMABLE,
  NOTHING_YET,
  TIERS,
  claimOf,
  needsInvite,
  tierNamed,
} from './content'
import type { AffiliateTier } from '@pairlens/shared/affiliates'
import type { Claim } from './content'
import type { AffiliateProfile } from '@/lib/affiliate-api'
import { SITE } from '@/lib/site'
import { track } from '@/scripts/analytics-events'

export default function ClaimForm() {
  const [claim, setClaim] = useState(NOTHING_YET)
  /** The link this account has, once it is signed in. */
  const [profile, setProfile] = useState<AffiliateProfile>()
  const { tier, venues, params } = claim

  const change = (part: Partial<Claim>) =>
    setClaim((was) => ({ ...was, ...part }))

  const pickTier = (id: AffiliateTier) => {
    const next = tierNamed(id)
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
              label: `${name}, ${count} exchanges`,
            }))}
            value={tier.id}
            onValueChange={pickTier}
          />
          {needsInvite(claim, profile?.tier) && (
            <div className="aff-code">
              <Field
                label={`Your ${tier.name} code`}
                example={`${tier.name.toUpperCase()}-7K2M9-QX4RT`}
                value={claim.invite}
                onChange={(invite) => change({ invite })}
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
            Pick your exchanges
          </Step>
          <p>
            {venues.length} of {tier.venues} picked.
          </p>
          <div className="aff-venues" role="group" aria-label="Exchanges">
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
            <p>Choose an exchange above to enter your referral code.</p>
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
                      example={field.example}
                      expected={field}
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

      <GetLink
        claim={claim}
        profile={profile}
        onProfile={(next, show) => {
          setProfile(next)
          if (show) setClaim(claimOf(next))
        }}
      />
    </div>
  )
}
