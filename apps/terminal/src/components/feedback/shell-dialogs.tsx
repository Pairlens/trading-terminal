// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two dialogs the rail opens. They hang above the shell branch, so a
 * resize across the phone's width does not take one down half way through.
 */
import { useEffect } from 'react'

import { DesktopDownloadDialog } from './desktop-download-dialog'
import { FeedbackDialog } from './feedback-dialog'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { DESKTOP_CTA_SEEN_KEY } from '@/lib/desktop-download'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'
import { useShellStore } from '@/stores/shell-store'

export function FeedbackHost() {
  const open = useShellStore((state) => state.feedbackOpen)
  const setOpen = useShellStore((state) => state.setFeedbackOpen)
  return <FeedbackDialog open={open} onOpenChange={setOpen} />
}

export function DesktopDownloadHost() {
  // A store because the Notifications and Bots nudge opens this same dialog
  // from deep in the tree (see stores/desktop-cta-store).
  const open = useDesktopCtaStore((state) => state.isOpen)
  const scene = useDesktopCtaStore((state) => state.scene)
  const setOpen = useDesktopCtaStore((state) => state.setOpen)
  // Device-local: the ping badge is a one-time nudge, not a permanent decoration.
  const [seen, setSeen] = usePersistedState<boolean>(
    DESKTOP_CTA_SEEN_KEY,
    false,
  )

  // Whoever opened it, the pitch has now been read — retire the ping badge.
  useEffect(() => {
    if (open && !seen) setSeen(true)
  }, [open, seen, setSeen])

  return (
    <DesktopDownloadDialog open={open} scene={scene} onOpenChange={setOpen} />
  )
}
