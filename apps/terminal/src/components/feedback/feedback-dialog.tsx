// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The one place a user can talk back from inside the app, with two paths
 * behind one entry point:
 *
 *   - "Share feedback" → the PostHog survey (rating, what matters, what to
 *     improve), rendered by us from the live definition.
 *   - "Report a bug" → free-text, ours end to end, and the path that still
 *     works when the survey can't be reached.
 *
 * The two names ARE the title: both paths are one click deep, and someone who
 * opened the wrong one switches without losing what they typed (both panels
 * stay mounted).
 */

import { useState } from 'react'

import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@pairlens/ui/components/ui/tabs'

import { BugReportForm } from './bug-report-form'
import { SurveyForm } from './survey-form'
import { isAnalyticsConfigured } from '@/lib/analytics'

/** A tab drawn as a headline: the one you are on is said out loud. */
const TITLE =
  'h-auto flex-none rounded-md px-0 font-display text-[26px] leading-none font-bold tracking-[-0.055em] whitespace-normal data-active:bg-transparent'

type FeedbackTab = 'survey' | 'bug'

type FeedbackDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function FeedbackDialog({ open, onOpenChange }: FeedbackDialogProps) {
  const { t } = useTranslation()
  // No analytics key in this build means the survey can never be reported;
  // the bug form still has its copy-to-clipboard path, so it takes over.
  const surveyAvailable = isAnalyticsConfigured()
  const [tab, setTab] = useState<FeedbackTab>(
    surveyAvailable ? 'survey' : 'bug',
  )

  const close = () => onOpenChange(false)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[24px] p-0 sm:max-w-[520px]">
        <DialogTitle className="sr-only">
          {t('feedback.dialogTitle')}
        </DialogTitle>
        <Tabs
          className="min-h-0 gap-0"
          onValueChange={(value) => setTab(value as FeedbackTab)}
          value={tab}
        >
          <div className="px-6 pt-6 pr-12">
            <TabsList className="h-auto! w-full flex-wrap justify-start gap-x-5 gap-y-1.5">
              <TabsTrigger
                className={TITLE}
                disabled={!surveyAvailable}
                value="survey"
              >
                {t('feedback.tabSurvey')}
              </TabsTrigger>
              <TabsTrigger className={TITLE} value="bug">
                {t('feedback.title')}
              </TabsTrigger>
            </TabsList>
            <DialogDescription className="mt-3 text-[15px] leading-[1.42] text-pretty">
              {t('feedback.description')}
            </DialogDescription>
          </div>

          <TabsContent
            className="min-h-0 overflow-y-auto px-6 pt-5 pb-6"
            keepMounted
            value="survey"
          >
            {surveyAvailable ? <SurveyForm onDone={close} /> : null}
          </TabsContent>
          <TabsContent
            className="min-h-0 overflow-y-auto px-6 pt-5 pb-6"
            keepMounted
            value="bug"
          >
            <BugReportForm onDone={close} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
