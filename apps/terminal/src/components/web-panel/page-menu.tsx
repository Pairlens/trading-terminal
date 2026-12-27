// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Everything else a page can do, behind the three dots. */
import { useState } from 'react'
import {
  AppWindow,
  Bookmark,
  BookmarkCheck,
  Ellipsis,
  ExternalLink,
  Minus,
  Moon,
  Plus,
  Trash2,
  ZoomIn,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { ROW_BUTTON } from './address-row'
import type { WebPage } from '@/lib/web-panel/pages'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { hostOf } from '@/lib/web-panel/address'
import { openExternalUrl } from '@/lib/platform'
import { toast } from '@/lib/messages'
import { useWebMemory } from '@/stores/web-memory-store'
import { useWebPages, webPages } from '@/lib/web-panel/pages'

const SIZES = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

export function PageMenu({
  page,
  onAsk,
  onWindow,
}: {
  page: WebPage | undefined
  onAsk: () => void
  onWindow: () => void
}) {
  const { t } = useTranslation()
  const abilities = useWebPages((state) => state.abilities)
  const { kept, toggleKept, zooms, setZoom, darkPages, setDarkPages } =
    useWebMemory()
  const [sure, setSure] = useState(false)
  const open = page && !page.fake ? page : null
  const saved = open !== null && kept.some((entry) => entry.url === open.url)
  const host = open ? hostOf(open.url) : ''
  const zoom = zooms[host] ?? 1

  const resize = (by: 1 | -1 | 0) => {
    const at = SIZES.reduce(
      (best, size, i) =>
        Math.abs(size - zoom) < Math.abs(SIZES[best] - zoom) ? i : best,
      0,
    )
    const next = by === 0 ? 1 : SIZES[at + by]
    if (next === undefined) return
    setZoom(host, next)
    webPages.zoomChanged()
  }

  const forget = () => {
    if (!sure) {
      setSure(true)
      return
    }
    setSure(false)
    useWebMemory.getState().forgetVisits()
    void webPages.forget().then(
      () => toast.success(t('webPane.forgotten')),
      () => toast.error(t('webPane.notForgotten')),
    )
  }

  return (
    <DropdownMenu onOpenChange={() => setSure(false)}>
      <DropdownMenuTrigger
        className={ROW_BUTTON}
        aria-label={t('webPane.more')}
        title={t('webPane.more')}
      >
        <Ellipsis className="size-[17px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[276px]">
        <DropdownMenuItem disabled={!open} onClick={onAsk}>
          <AssistantMark size={15} />
          {t('webPane.ask')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!open}
          onClick={() =>
            open &&
            toggleKept({ url: open.url, title: open.title, icon: open.icon })
          }
        >
          {saved ? <BookmarkCheck /> : <Bookmark />}
          {saved ? t('webPane.unsave') : t('webPane.save')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!open} onClick={onWindow}>
          <AppWindow />
          {t('webPane.ownWindow')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!open}
          onClick={() => open && void openExternalUrl(open.url)}
        >
          <ExternalLink />
          {t('webPane.inBrowser')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div
          role="group"
          aria-label={t('webPane.size')}
          className="flex h-9 items-center gap-2.5 pr-1 pl-2.5 text-sm"
        >
          <ZoomIn className="size-4 text-quiet" />
          <span className="flex-1">{t('webPane.size')}</span>
          <DropdownMenuItem
            closeOnClick={false}
            disabled={!open || zoom <= SIZES[0]}
            onClick={() => resize(-1)}
            aria-label={t('webPane.smaller')}
            className="size-7 justify-center p-0"
          >
            <Minus />
          </DropdownMenuItem>
          <DropdownMenuItem
            closeOnClick={false}
            disabled={!open}
            onClick={() => resize(0)}
            aria-label={t('webPane.fits')}
            className="h-7 min-w-14 justify-center px-1 text-[12.5px] tabular-nums"
          >
            {zoom === 1 ? t('webPane.fits') : `${Math.round(zoom * 100)}%`}
          </DropdownMenuItem>
          <DropdownMenuItem
            closeOnClick={false}
            disabled={!open || zoom >= (SIZES.at(-1) ?? 2)}
            onClick={() => resize(1)}
            aria-label={t('webPane.bigger')}
            className="size-7 justify-center p-0"
          >
            <Plus />
          </DropdownMenuItem>
        </div>
        {abilities.dark && (
          <DropdownMenuCheckboxItem
            checked={darkPages}
            closeOnClick={false}
            onCheckedChange={(on) => setDarkPages(on)}
          >
            <Moon />
            {t('webPane.darkPages')}
          </DropdownMenuCheckboxItem>
        )}
        {abilities.ownStore && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem closeOnClick={sure} onClick={forget}>
              <Trash2 />
              {sure ? t('webPane.forgetSure') : t('webPane.forget')}
            </DropdownMenuItem>
            <p className="px-2.5 pt-0.5 pb-1.5 text-xs leading-snug text-quiet">
              {t('webPane.forgetNote')}
            </p>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
