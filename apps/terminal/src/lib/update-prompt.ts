// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an update says, the same on desktop and on the web. The two updaters
 * (`updater.ts`, `web-updater.ts`) find the new version and put it in place;
 * the words, and how often they are said, are here.
 *
 * - A RECOMMENDED update is one message that waits. Closing it means "not
 *   today": it is not said again for a day, whatever comes out meanwhile.
 *   Asking by hand always answers.
 * - A MANDATORY update is said to somebody signed in whose account no longer
 *   takes this version. It can be closed as well, because it may be lying over
 *   a chart, and comes back within the hour until the account works again.
 *
 * Neither ever restarts or reloads by itself: there may be an order half
 * typed. All of it lives in one message, so they never pile up.
 */
import { Download, LoaderCircle } from 'lucide-react'

import type { MessageEnd } from '@/lib/messages'

import { track } from '@/lib/analytics-events'
import i18n from '@/lib/i18n'
import { change, hush, toast, useMessagesStore } from '@/lib/messages'
import { isMachineText } from '@/lib/messages/machine-text'
import { isStandalone, openExternalUrl } from '@/lib/platform'
import { updateNow } from '@/lib/update-check'
import { onWindowLeader } from '@/lib/window-leader'
import { whenWindowVisible } from '@/lib/window-visibility'
import { setUpdateRun } from '@/stores/update-store'

export const UPDATE_MESSAGE = 'app-update'
/** The home page's blue: an update is about the app, not about one of its pages. */
export const UPDATE_COLOR = 'var(--section-pairs)'
export const INSTALL_PAGE = 'https://pairlens.finance/install'

const SNOOZED_KEY = 'pairlens:update-snoozed-until'
export const SNOOZE_MS = 24 * 60 * 60 * 1000
const ASK_AGAIN_MS = 60 * 60 * 1000

const t = (key: string) => i18n.t(`updater.${key}`)

/** "Restart & update" on desktop, "Refresh" in a browser. */
export const updateButtonKey = isStandalone
  ? 'updater.installNow'
  : 'updater.refreshNow'

function openMessage() {
  return useMessagesStore
    .getState()
    .messages.find((m) => m.id === UPDATE_MESSAGE && !m.leaving)
}

const putAway = (how: MessageEnd) => how === 'closed' || how === 'swiped'

/**
 * Finding the newest version takes a moment. The message stays, busy, until
 * the updater says how that went. Closing it now is not "not today": they
 * already said yes.
 */
export function sayLooking(): void {
  change(UPDATE_MESSAGE, {
    icon: LoaderCircle,
    actions: [],
    onGone: undefined,
  })
}

// ── Recommended ──────────────────────────────────────────────────────

function isSnoozed(): boolean {
  try {
    const until = Number(localStorage.getItem(SNOOZED_KEY))
    // A clock that was set back must not silence updates for months.
    return until > Date.now() && until <= Date.now() + SNOOZE_MS
  } catch {
    return false
  }
}

function snooze(): void {
  try {
    localStorage.setItem(SNOOZED_KEY, String(Date.now() + SNOOZE_MS))
  } catch {
    // Not remembered, so it is said again at the next check.
  }
}

export function recommendUpdate(options: {
  /** Shown next to our name. Left out when only the build moved. */
  version?: string
  accept: () => void
  /** Somebody pressed "Check for updates". */
  asked?: boolean
}): void {
  const { version, accept, asked = false } = options
  if (accountPaused) {
    if (asked) sayMandatory()
    return
  }
  if (!asked && isSnoozed()) return
  if (!openMessage()) {
    track('update_prompt', { kind: 'recommended', action: 'shown' })
  }
  toast(t('available'), {
    id: UPDATE_MESSAGE,
    icon: Download,
    color: UPDATE_COLOR,
    description: version
      ? `${t('availableDesc')} ${version}`
      : t('availableDesc'),
    duration: Infinity,
    action: {
      label: i18n.t(updateButtonKey),
      onClick: () => {
        track('update_prompt', { kind: 'recommended', action: 'accepted' })
        accept()
      },
    },
    onGone: (how) => {
      if (!putAway(how)) return
      snooze()
      track('update_prompt', { kind: 'recommended', action: 'closed' })
    },
  })
}

// ── Mandatory ────────────────────────────────────────────────────────

let accountPaused = false

/** Starts the update a mandatory prompt offers, wherever its button is. */
export function acceptMandatoryUpdate(): void {
  track('update_prompt', { kind: 'required', action: 'accepted' })
  void updateNow()
}

function sayMandatory(): void {
  if (!openMessage()?.needsYou) {
    track('update_prompt', { kind: 'required', action: 'shown' })
  }
  toast(t('requiredTitle'), {
    id: UPDATE_MESSAGE,
    icon: Download,
    color: UPDATE_COLOR,
    description: t('requiredDesc'),
    needsYou: true,
    actions: [
      {
        label: i18n.t(updateButtonKey),
        onPress: () => {
          sayLooking()
          acceptMandatoryUpdate()
        },
        below: true,
      },
    ],
    onGone: (how) => {
      if (putAway(how)) {
        track('update_prompt', { kind: 'required', action: 'closed' })
      }
    },
  })
}

/**
 * Says it now and every hour until the returned function is called. On desktop
 * one window speaks for all of them, like every other update message.
 */
export function askForMandatoryUpdate(): () => void {
  accountPaused = true
  let timer: ReturnType<typeof setInterval> | undefined

  const ask = () => {
    whenWindowVisible(() => {
      // Not over a download that is already running, or its result.
      if (accountPaused && !openMessage()) sayMandatory()
    })
  }
  const begin = () => {
    // A recommended update may be on screen. This one takes its place.
    whenWindowVisible(() => {
      if (accountPaused) sayMandatory()
    })
    timer = setInterval(ask, ASK_AGAIN_MS)
  }
  const stopListening = isStandalone
    ? onWindowLeader((leads) => {
        if (leads) begin()
      })
    : (begin(), () => {})

  return () => {
    accountPaused = false
    stopListening()
    clearInterval(timer)
    if (openMessage()?.needsYou) hush(UPDATE_MESSAGE, 'time')
  }
}

// ── How it went ──────────────────────────────────────────────────────

const downloadIt = () =>
  isStandalone
    ? {
        action: {
          label: t('download'),
          onClick: () => void openExternalUrl(INSTALL_PAGE),
        },
      }
    : {}

/** The account wants a newer version and there is none to be had yet. */
export function sayUpdateNotReady(): void {
  setUpdateRun({ step: 'not-ready' })
  toast.warning(t('notReadyTitle'), {
    id: UPDATE_MESSAGE,
    description: t(isStandalone ? 'tryAgainOrDownload' : 'tryAgain'),
    ...downloadIt(),
  })
}

export function sayUpdateFailed(error: unknown): void {
  setUpdateRun({ step: 'failed' })
  const reason = String(error)
  toast.error(t('installFailed'), {
    id: UPDATE_MESSAGE,
    description: isMachineText(reason)
      ? t(isStandalone ? 'tryAgainOrDownload' : 'tryAgain')
      : reason,
    duration: 10_000,
    ...downloadIt(),
  })
}

export function sayUpToDate(): void {
  toast.success(t('upToDate'), { id: UPDATE_MESSAGE })
}

export function sayCheckFailed(error: unknown): void {
  toast.error(t('checkFailed'), {
    id: UPDATE_MESSAGE,
    description: String(error),
  })
}
