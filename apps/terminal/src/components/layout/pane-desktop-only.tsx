// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a pane shows in a browser when the pane itself is desktop-only.
 *
 * The picker already badges and refuses these panes here, so this is the
 * backstop for the ways one arrives anyway: a layout saved on the desktop and
 * synced, a workspace template, an omni-search jump. The pane says what it is
 * rather than rendering a surface that quietly does nothing.
 *
 * Narrower than `DesktopOnlyState`, which replaces the WHOLE workspace because
 * every pane in it streams from the unreachable venue. Here exactly one pane is
 * affected and the rest of the workspace is live, so this stays inside its own
 * box, sizes down with it, and opens the shared download dialog through the
 * store instead of mounting a second copy of it.
 */
import { Globe, Monitor } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ReactNode } from 'react'
import type { SceneId } from '@/components/feedback/desktop-scenes'
import { OS_ICON } from '@/components/feedback/os-icons'
import {
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
} from '@/components/panes/pane-notice'
import { detectOs } from '@/lib/desktop-download'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'

export function PaneDesktopOnly({
  titleKey,
  descriptionKey,
  art,
  logo,
  scene = 'venues',
}: {
  titleKey: string
  descriptionKey: string
  /** A drawing of its own, for a panel that is not a venue. */
  art?: ReactNode
  /** The venue's mark, when the caller knows which venue refused. */
  logo?: string
  /** What the download window starts with. */
  scene?: SceneId
}) {
  const { t } = useTranslation()
  const openDesktopCta = useDesktopCtaStore((s) => s.open)

  // The machine's own platform mark, so the button says WHICH build it means.
  const os = detectOs()
  const OsIcon = os ? OS_ICON[os] : null

  return (
    <PaneNotice
      art={
        art ?? (
          <NoticeTiles
            a={logo ? { src: logo } : { fill: 'bg-cream', icon: Globe }}
            b={{ fill: 'bg-raised text-foreground', icon: Monitor }}
          />
        )
      }
      body={t(descriptionKey)}
      title={t(titleKey)}
    >
      <PaneNoticeButton onClick={() => openDesktopCta(scene)}>
        {OsIcon ? <OsIcon /> : <Monitor strokeWidth={2} />}
        {t('nav.getDesktopApp')}
      </PaneNoticeButton>
    </PaneNotice>
  )
}
