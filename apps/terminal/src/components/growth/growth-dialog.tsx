// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The growth dialog: a rare, well-earned ask to support Pairlens. Today the
 * only action is a GitHub star; review sites and friends will join the
 * registry in lib/growth/growth-prompt.ts, each with a copy block here.
 *
 * When it shows is the whole feature — the engine only surfaces it to
 * people who have used the terminal on separate days and gone deep on at
 * least one axis, at most once per two weeks, and every "no" sticks. See
 * lib/growth/growth-prompt.ts for the rules and hooks/use-growth-prompt.ts
 * for the host.
 *
 * A gold card (`components/chrome/moment`): one question, the way to say yes,
 * and two ways to say no that are as easy to press.
 */

import { useTranslation } from 'react-i18next'

import { Star } from 'lucide-react'
import { Dialog } from '@pairlens/ui/components/ui/dialog'

import type { LucideIcon } from 'lucide-react'
import type { GrowthActionId } from '@/lib/growth/growth-prompt'
import {
  Moment,
  MomentActions,
  MomentButton,
  MomentText,
  MomentTitle,
} from '@/components/chrome/moment'
import { toast } from '@/lib/messages'
import { useGrowthPrompt } from '@/hooks/use-growth-prompt'
import { openExternalUrl } from '@/lib/platform'

/**
 * Per-action copy and its icon. Keys are full literals so the i18n orphan
 * audit can see them.
 */
const CONTENT: Record<
  GrowthActionId,
  {
    titleKey: string
    descriptionKey: string
    noteKey: string
    ctaKey: string
    thanksKey: string
    Icon: LucideIcon
  }
> = {
  'github-star': {
    titleKey: 'growth.githubStar.title',
    descriptionKey: 'growth.githubStar.description',
    noteKey: 'growth.githubStar.note',
    ctaKey: 'growth.githubStar.cta',
    thanksKey: 'growth.githubStar.thanks',
    Icon: Star,
  },
}

/**
 * Mount once above the shell branch: the engine decides when (and whether)
 * anything renders, so this is inert for everyone who hasn't earned an ask.
 */
export function GrowthPromptHost() {
  const { t } = useTranslation()
  const prompt = useGrowthPrompt()

  if (!prompt.action) return null
  const content = CONTENT[prompt.action.id]
  const url = prompt.action.url
  const { Icon } = content

  const onCta = () => {
    prompt.complete()
    void openExternalUrl(url)
    toast.success(t(content.thanksKey))
  }

  return (
    <Dialog open={prompt.open} onOpenChange={prompt.onOpenChange}>
      <Moment ground="gold">
        <p className="text-[15px] font-semibold">{t('growth.eyebrow')}</p>
        <MomentTitle className="mt-8 text-[46px] leading-[0.92]">
          {t(content.titleKey)}
        </MomentTitle>
        <MomentText ground="gold">{t(content.descriptionKey)}</MomentText>
        <p className="mt-2.5 text-[15px] leading-[1.42] font-medium text-pretty">
          {t(content.noteKey)}
        </p>

        <MomentActions>
          <MomentButton
            className="[&_svg]:transition-transform [&_svg]:duration-500 [&_svg]:ease-settle [&:hover_svg]:rotate-[72deg] [&:hover_svg]:fill-current"
            ground="gold"
            onClick={onCta}
          >
            <Icon strokeWidth={2} />
            {t(content.ctaKey)}
          </MomentButton>
          <MomentButton ground="gold" onClick={prompt.snooze} second>
            {t('growth.later')}
          </MomentButton>
        </MomentActions>

        <button
          className="mt-3 rounded-sm text-[13px] font-medium underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-ink"
          onClick={prompt.optOut}
          type="button"
        >
          {t('growth.never')}
        </button>
      </Moment>
    </Dialog>
  )
}
