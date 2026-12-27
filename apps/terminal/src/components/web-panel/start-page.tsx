// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A page that is not open yet: the places worth reading about what is on the
 * chart, what you saved, and where you were before.
 */
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'

import { PageIcon, SiteLogo } from './site-logo'
import type { SiteId } from '@/lib/web-panel/sites'
import type { Subject } from '@/lib/web-panel/subject'
import type { VisitedPage } from '@/stores/web-memory-store'
import { hostOf, pageName } from '@/lib/web-panel/address'
import { SITES, SITE_HINTS, sitesFor } from '@/lib/web-panel/sites'
import { subjectLabel } from '@/lib/web-panel/subject'
import { useWebMemory } from '@/stores/web-memory-store'

const SHOWN_BEFORE = 6

export function SiteTiles({
  subject,
  onSite,
}: {
  subject: Subject | null
  onSite: (site: SiteId, logo: Element | null) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-1 gap-1.5 @min-[270px]/pane:grid-cols-2 @min-[640px]/pane:grid-cols-3">
      {sitesFor(subject).map((site) => (
        <button
          key={site.id}
          type="button"
          onClick={(event) =>
            onSite(
              site.id,
              event.currentTarget.querySelector('[data-site-logo]'),
            )
          }
          className="group/site flex h-[62px] min-w-0 cursor-pointer items-center gap-2.5 rounded-xl bg-well px-2.5 text-left transition-[transform,background-color] duration-150 outline-none hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring active:translate-y-[3px]"
        >
          <SiteLogo
            site={site.id}
            className="size-[34px] transition-transform duration-300 ease-drop group-hover/site:scale-108 group-hover/site:-rotate-7 motion-reduce:transition-none"
          />
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] leading-tight font-semibold tracking-[-0.03em]">
              {site.name}
            </span>
            <span className="mt-0.5 line-clamp-2 block text-xs leading-[1.2] text-quiet">
              {t(SITE_HINTS[site.id])}
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}

export function PageRows({
  title,
  pages,
  onPage,
  onRemove,
}: {
  title: string
  pages: ReadonlyArray<VisitedPage>
  onPage: (page: VisitedPage) => void
  onRemove?: (page: VisitedPage) => void
}) {
  const { t } = useTranslation()
  if (pages.length === 0) return null
  return (
    <section>
      <h4 className="mb-1.5 px-1.5 text-[13px] font-medium text-quiet">
        {title}
      </h4>
      {pages.map((page) => (
        <div key={page.url} className="group/row relative flex items-center">
          <button
            type="button"
            onClick={() => onPage(page)}
            className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[9px] px-1.5 text-left text-sm outline-none hover:bg-well focus-visible:bg-well"
          >
            <PageIcon url={page.url} icon={page.icon} className="size-5" />
            <span className="min-w-0 flex-1 truncate">
              {pageName(page.title, page.url)}
            </span>
            <span className="max-w-[38%] shrink-0 truncate text-[12.5px] text-quiet group-focus-within/row:pr-6 group-hover/row:pr-6">
              {hostOf(page.url)}
            </span>
          </button>
          {onRemove && (
            <button
              type="button"
              aria-label={t('webPane.unsave')}
              title={t('webPane.unsave')}
              onClick={() => onRemove(page)}
              className="absolute right-1 flex size-6 cursor-pointer items-center justify-center rounded-md text-quiet opacity-0 outline-none group-hover/row:opacity-100 hover:text-foreground focus-visible:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
    </section>
  )
}

export function StartPage({
  subject,
  other,
  onSite,
  onPage,
}: {
  subject: Subject | null
  /** Asked for from a page that is open, to go somewhere else. */
  other: boolean
  onSite: (site: SiteId, logo: Element | null) => void
  onPage: (page: VisitedPage) => void
}) {
  const { t } = useTranslation()
  const kept = useWebMemory((state) => state.kept)
  const visited = useWebMemory((state) => state.visited)
  const toggleKept = useWebMemory((state) => state.toggleKept)
  const name = subject ? subjectLabel(subject) : ''
  // A question has no short name, and a headline is no place for all of it.
  const short = name !== '' && name.length <= 18

  return (
    <div
      data-web-start=""
      className="h-full space-y-5 overflow-y-auto overscroll-contain px-1 pt-2.5 pb-3"
    >
      <div>
        <h3 className="px-1 pb-4 font-display text-[clamp(22px,8cqw,30px)] leading-none font-semibold tracking-[-0.05em] text-balance">
          {short
            ? t(other ? 'webPane.otherPlace' : 'webPane.nextTo', { name })
            : t(other ? 'webPane.otherPlaceAlone' : 'webPane.nextToAlone')}
        </h3>
        <SiteTiles subject={subject} onSite={onSite} />
      </div>
      <PageRows
        title={t('webPane.saved')}
        pages={kept}
        onPage={onPage}
        onRemove={toggleKept}
      />
      <PageRows
        title={t('webPane.before')}
        pages={visited.slice(0, SHOWN_BEFORE)}
        onPage={onPage}
      />
    </div>
  )
}

/** What a panel is about to show: in your hand, and until its page is there. */
export function OnItsWay({ site, url }: { site: SiteId | null; url: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-3 text-center">
      {site ? (
        <SiteLogo site={site} className="size-14" />
      ) : (
        <PageIcon url={url} icon="" className="size-14" />
      )}
      <span className="max-w-full truncate font-display text-xl leading-tight font-semibold tracking-[-0.04em]">
        {site ? SITES[site].name : hostOf(url)}
      </span>
    </div>
  )
}
