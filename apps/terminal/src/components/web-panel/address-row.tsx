// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The row over a page. Not an address but a sentence: "X about DOGE". Both
 * words can be changed, and the second one is in the colour of what is on the
 * chart for as long as the page follows it.
 *
 * The address itself is one click away, on the empty part of the row.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  Hash,
  Link2,
  Loader2,
  Pin,
  RotateCw,
  Search,
  Type,
} from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { PageIcon, SiteLogo } from './site-logo'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { Look, Site } from '@/lib/web-panel/sites'
import type { Subject } from '@/lib/web-panel/subject'
import type { WebPage } from '@/lib/web-panel/pages'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { hostOf, pageName } from '@/lib/web-panel/address'
import { looksFor } from '@/lib/web-panel/sites'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { subjectLabel } from '@/lib/web-panel/subject'

export const ROW_BUTTON =
  'flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-pick text-quiet transition-transform duration-100 outline-none hover:bg-well hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-35 aria-expanded:bg-raised aria-expanded:text-foreground'

const LOOK_ICON: Record<Look, typeof Hash> = {
  ticker: Hash,
  name: Type,
  contract: FileText,
}

export type Sentence = {
  site: Site
  subject: Subject
  /** It stays on this, whatever the chart does. */
  stays: boolean
  look: Look | null
  onLook: (look: Look) => void
  onFollow: () => void
  onStay: () => void
}

export function AddressRow({
  page,
  sentence,
  typing,
  typed,
  onTyped,
  onType,
  onTypeKey,
  onSites,
  sitesOpen,
  onBack,
  onForward,
  onReload,
  children,
}: {
  page: WebPage | undefined
  /** Null on a page that is about nothing in particular. */
  sentence: Sentence | null
  typing: boolean
  typed: string
  onTyped: (text: string) => void
  /** Open or close the field. */
  onType: (typing: boolean) => void
  onTypeKey: (event: KeyboardEvent<HTMLInputElement>) => void
  onSites: () => void
  sitesOpen: boolean
  onBack: () => void
  onForward: () => void
  onReload: () => void
  /** The menu at the end. */
  children: ReactNode
}) {
  const { t } = useTranslation()
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!typing) return
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [typing])

  const asksFirst = !page || typing
  const name = page ? pageName(page.title, page.url) : ''
  /**
   * The empty part of the row, and not a word in it. The menu of a word hangs
   * outside the row, but React still tells the row about a press on it.
   */
  const onRow = (event: MouseEvent) => {
    const pressed = event.target as Element
    if (!event.currentTarget.contains(pressed)) return
    if (!pressed.closest('button')) onType(true)
  }

  return (
    <div className="flex h-[42px] shrink-0 items-center gap-0.5 pb-1.5">
      <button
        type="button"
        className={ROW_BUTTON}
        disabled={!page?.back && !page?.fake}
        onClick={onBack}
        aria-label={t('common.back')}
        title={t('common.back')}
      >
        <ArrowLeft className="size-[17px]" />
      </button>
      <button
        type="button"
        className={cn(ROW_BUTTON, 'hidden @min-[250px]/pane:flex')}
        disabled={!page?.forward}
        onClick={onForward}
        aria-label={t('webPane.forward')}
        title={t('webPane.forward')}
      >
        <ArrowRight className="size-[17px]" />
      </button>

      {asksFirst ? (
        <label
          className={cn(
            'mx-0.5 flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-chip px-2.5 text-quiet',
            typing ? 'bg-raised text-foreground' : 'bg-well',
          )}
        >
          <Search className="size-4 shrink-0" />
          <input
            ref={field}
            type="text"
            inputMode="url"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            value={typed}
            aria-label={t('webPane.address')}
            placeholder={t('webPane.addressHint')}
            onFocus={() => !typing && onType(true)}
            onChange={(event) => onTyped(event.target.value)}
            onKeyDown={onTypeKey}
            className="h-full min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none placeholder:font-normal placeholder:text-quiet"
          />
        </label>
      ) : (
        <div
          onClick={onRow}
          title={page.fake ? undefined : page.url}
          className="mx-0.5 flex h-[34px] min-w-0 flex-1 cursor-text items-center rounded-chip bg-well px-1 text-sm font-medium whitespace-nowrap"
        >
          {sentence && !page.fake ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <Trans
                i18nKey="webPane.sentence"
                components={{
                  site: (
                    <SiteWord
                      key="site"
                      site={sentence.site}
                      open={sitesOpen}
                      onPress={onSites}
                    />
                  ),
                  subject: <SubjectWord key="subject" {...sentence} />,
                  quiet: (
                    <span
                      key="quiet"
                      className="hidden text-quiet @min-[400px]/pane:inline"
                    />
                  ),
                }}
              />
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={onSites}
                aria-expanded={sitesOpen}
                aria-label={t('webPane.otherPlaceAlone')}
                className={WORD}
              >
                <PageIcon
                  url={page.fake ? '' : page.url}
                  icon={page.icon}
                  className="size-[18px]"
                />
                <span className="max-w-[24ch] truncate">
                  {hostOf(page.fake?.url ?? page.url)}
                </span>
                <ChevronDown className="size-[13px] shrink-0 text-quiet" />
              </button>
              {!page.fake && page.title && name !== hostOf(page.url) && (
                <span className="min-w-0 truncate pl-1.5 text-[13px] font-normal text-quiet">
                  {name}
                </span>
              )}
            </>
          )}
        </div>
      )}

      <button
        type="button"
        className={ROW_BUTTON}
        disabled={!page || page.fake !== null}
        onClick={onReload}
        aria-label={t('webPane.reload')}
        title={t('webPane.reload')}
      >
        {page?.loading ? (
          <Loader2 className="size-[15px] animate-spin" />
        ) : (
          <RotateCw className="size-[15px]" />
        )}
      </button>
      {children}
    </div>
  )
}

const WORD =
  'flex h-[26px] min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded-[7px] pr-1.5 pl-1 font-semibold outline-none hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-raised'

function SiteWord({
  site,
  open,
  onPress,
}: {
  site: Site
  open: boolean
  onPress: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onPress}
      aria-expanded={open}
      title={t('webPane.otherPlaceAlone')}
      className={WORD}
    >
      <SiteLogo site={site.id} className="size-[18px]" />
      <span className="sr-only @min-[280px]/pane:not-sr-only">{site.name}</span>
      <ChevronDown className="hidden size-[13px] text-quiet @min-[330px]/pane:block" />
    </button>
  )
}

/** When the chart changes, the new name rolls in where the old one was. */
function useRoll(word: string) {
  const ref = useRef<HTMLSpanElement>(null)
  const before = useRef(word)
  useLayoutEffect(() => {
    if (before.current === word) return
    before.current = word
    if (prefersReducedMotion()) return
    ref.current?.animate(
      [
        { transform: 'translateY(100%)', opacity: 0 },
        { transform: 'translateY(-8%)', opacity: 1, offset: 0.7 },
        { transform: 'none' },
      ],
      { duration: 300, easing: 'ease-out' },
    )
    ref.current
      ?.closest('button')
      ?.animate(
        [
          { transform: 'none' },
          { transform: 'scale(1.09)' },
          { transform: 'none' },
        ],
        { duration: 320, easing: 'ease-out' },
      )
  }, [word])
  return ref
}

/** In a very narrow panel the name needs the room, and the colour says it. */
const CHIP_ICON = 'hidden size-[13px] shrink-0 @min-[250px]/pane:block'

function SubjectWord({
  site,
  subject,
  stays,
  look,
  onLook,
  onFollow,
  onStay,
}: Sentence) {
  const { t } = useTranslation()
  const name = subjectLabel(subject)
  const roll = useRoll(name)
  const looks = looksFor(site, subject)
  // X is searched by ticker and everything else by name, when there is one.
  const usual: Look = site.id === 'x' || !subject.name ? 'ticker' : 'name'
  const chosen = look ?? usual

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title={
          stays ? t('webPane.staysOn', { name }) : t('webPane.followsTheChart')
        }
        className={cn(
          'flex h-[26px] min-w-0 cursor-pointer items-center gap-1.5 rounded-[7px] pr-2 pl-1.5 text-[13.5px] font-bold transition-[background-color,color,transform] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5',
          stays
            ? 'bg-raised text-foreground'
            : assetClassVisual(subject.cls).fill,
        )}
      >
        {stays ? (
          <Pin className={CHIP_ICON} strokeWidth={2.5} />
        ) : (
          <Link2 className={CHIP_ICON} strokeWidth={2.5} />
        )}
        <span className="block min-w-0 overflow-hidden">
          <span ref={roll} className="block max-w-[26ch] truncate leading-5">
            {name}
          </span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[268px]">
        <DropdownMenuItem onClick={onFollow}>
          <Link2 />
          {t('webPane.followTheChart')}
          {!stays && <Check className="ml-auto" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onStay}>
          <Pin />
          <span className="truncate">{t('webPane.stayOn', { name })}</span>
          {stays && <Check className="ml-auto" />}
        </DropdownMenuItem>
        {looks.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('webPane.lookFor')}</DropdownMenuLabel>
              {looks.map(({ look: way, says }) => {
                const Icon = LOOK_ICON[way]
                return (
                  <DropdownMenuItem key={way} onClick={() => onLook(way)}>
                    <Icon />
                    <span className="truncate">
                      {way === 'contract' ? t('webPane.contract') : says}
                    </span>
                    <span className="ml-auto text-xs text-quiet">
                      {way === chosen ? (
                        <Check className="text-foreground" />
                      ) : (
                        way === 'contract' &&
                        `${says.slice(0, 4)}…${says.slice(-4)}`
                      )}
                    </span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
